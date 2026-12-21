import { createClient } from "@supabase/supabase-js";

const corsHeaders = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

Deno.serve(async (req) => {
  // Responder a solicitudes CORS
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders,
    });
  }

  // Permitir solamente POST
  if (req.method !== "POST") {
    return json(
      { error: "Method not allowed" },
      405,
    );
  }

  try {
    // Verificar origen
    const origin = req.headers.get("origin");
    const allowedOrigin = Deno.env.get("ALLOWED_ORIGIN");

    if (!allowedOrigin || origin !== allowedOrigin) {
      return json(
        { error: "Origin not allowed" },
        403,
      );
    }

    // Obtener datos del formulario
    let body: Record<string, unknown>;
    try {
      const submitted: unknown = await req.json();
      if (!isRecord(submitted)) {
        return json({ error: "Invalid request body" }, 400);
      }
      body = submitted;
    } catch {
      return json({ error: "Invalid request body" }, 400);
    }

    const turnstileToken = body["cf-turnstile-response"];

    if (
      typeof turnstileToken !== "string" ||
      !turnstileToken
    ) {
      return json(
        { error: "Turnstile verification required" },
        400,
      );
    }

    const turnstileSecret = Deno.env.get("TURNSTILE_SECRET_KEY");

    if (!turnstileSecret) {
      console.error("Turnstile secret missing");
      return json(
        { error: "Security configuration unavailable" },
        500,
      );
    }

    const verification = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          secret: turnstileSecret,
          response: turnstileToken,
        }),
      },
    );

    if (!verification.ok) {
      return json(
        { error: "Turnstile verification unavailable" },
        502,
      );
    }

    const verificationResult = await verification.json();

    if (!verificationResult.success) {
      return json(
        { error: "Turnstile verification failed" },
        403,
      );
    }

    // Comprobar que el token corresponde a nuestro sitio
    const expectedHostname = new URL(allowedOrigin).hostname;

    if (verificationResult.hostname !== expectedHostname) {
      console.error("Turnstile hostname mismatch");

      return json(
        { error: "Invalid verification hostname" },
        403,
      );
    }
    const name = typeof body.nombre === "string" ? body.nombre.trim() : "";

    const subject = typeof body.asunto === "string" ? body.asunto.trim() : "";

    const email = typeof body.email === "string" ? body.email.trim() : "";

    const message = typeof body.mensaje === "string" ? body.mensaje.trim() : "";

    const website = body.website;

    // Protección antispam básica: honeypot
    if (
      typeof website === "string" &&
      website.trim() !== ""
    ) {
      return json({
        success: true,
        message: "Message received successfully",
      });
    }

    // Validar datos
    if (
      name.length < 2 ||
      name.length > 100 ||
      subject.length < 1 ||
      subject.length > 150 ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      message.length < 10 ||
      message.length > 5000
    ) {
      return json(
        { error: "Invalid form data" },
        400,
      );
    }

    // Crear cliente Supabase
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const rateLimitSecret = Deno.env.get("CONTACT_RATE_LIMIT_SECRET");

    const clientIp = req.headers.get("cf-connecting-ip");
    const rateLimitSecretBytes = rateLimitSecret
      ? new TextEncoder().encode(rateLimitSecret)
      : null;

    if (
      !rateLimitSecretBytes || rateLimitSecretBytes.length < 32 || !clientIp
    ) {
      console.error("Rate limit configuration unavailable");

      return json(
        { error: "Security verification unavailable" },
        503,
      );
    }

    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      rateLimitSecretBytes,
      {
        name: "HMAC",
        hash: "SHA-256",
      },
      false,
      ["sign"],
    );

    const signature = await crypto.subtle.sign(
      "HMAC",
      cryptoKey,
      new TextEncoder().encode(clientIp),
    );

    const clientHash = Array.from(new Uint8Array(signature))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");

    const { data: allowed, error: rateError } = await supabase.rpc(
      "check_contact_rate_limit",
      {
        p_client_hash: clientHash,
      },
    );

    if (rateError) {
      console.error("Rate limit error:", rateError);

      return json(
        { error: "Unable to verify request limit" },
        503,
      );
    }

    if (allowed !== true) {
      return json(
        {
          error: "Too many requests",
          message: "Intentá nuevamente más tarde.",
        },
        429,
      );
    }

    // Guardar mensaje en la base de datos
    const { data, error } = await supabase
      .from("contact_messages")
      .insert({
        name,
        subject,
        email,
        message,
        email_sent: false,
      })
      .select("id")
      .single();

    if (error) {
      console.error("Database error:", error);

      return json(
        { error: "Unable to save message" },
        500,
      );
    }

    // Obtener configuración de Resend
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const from = Deno.env.get("CONTACT_FROM_EMAIL");
    const to = Deno.env.get("CONTACT_TO_EMAIL");

    let emailSent = false;

    // Enviar notificación
    if (resendKey && from && to) {
      try {
        const response = await fetch(
          "https://api.resend.com/emails",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${resendKey}`,
              "Content-Type": "application/json",
            },

            body: JSON.stringify({
              from,
              to: [to],

              subject: `Nuevo mensaje desde mi CV: ${
                subject.replace(/[\r\n]/g, " ")
              }`,

              reply_to: email,
              text: `Nuevo mensaje recibido desde mi CV\n\n` +
                `Nombre: ${name}\n` +
                `Asunto: ${subject}\n` +
                `Email: ${email}\n\n` +
                `Mensaje:\n${message}`,
            }),
          },
        );

        if (response.ok) {
          emailSent = true;

          // Marcar notificación como enviada
          const { error: updateError } = await supabase
            .from("contact_messages")
            .update({
              email_sent: true,
            })
            .eq("id", data.id);

          if (updateError) {
            console.error(
              "Unable to update email status:",
              updateError,
            );
          }
        } else {
          console.error(
            "Resend error:",
            response.status,
          );
        }
      } catch (emailError) {
        console.error(
          "Email notification failed:",
          emailError,
        );
      }
    }

    // Respuesta al navegador
    if (!emailSent) {
      return json(
        {
          code: "stored_email_failed",
          message: "Message saved, but email notification failed",
        },
        502,
      );
    }

    return json({
      success: true,
      message: "Message received successfully",
    });
  } catch (error) {
    console.error(
      "Contact function error:",
      error,
    );

    return json(
      { error: "Unable to process request" },
      500,
    );
  }
});
