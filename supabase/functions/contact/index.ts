const notificationEmail =
  Deno.env.get("CONTACT_NOTIFICATION_EMAIL") ?? "claudioalbertogaleano@hotmail.com";

function jsonResponse(
  body: Record<string, string>,
  status: number,
  origin: string,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers": "authorization, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Content-Type": "application/json",
      "Vary": "Origin",
    },
  });
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

Deno.serve(async (request: Request): Promise<Response> => {
  const allowedOrigins = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const origin = request.headers.get("Origin") ?? "";

  if (!origin || !allowedOrigins.includes(origin)) {
    return new Response("Origin not allowed", { status: 403 });
  }

  if (request.method === "OPTIONS") {
    return jsonResponse({}, 200, origin);
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405, origin);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  const resendFromEmail = Deno.env.get("RESEND_FROM_EMAIL");

  if (!supabaseUrl || !serviceRoleKey || !resendApiKey || !resendFromEmail) {
    console.error("Contact function is missing required environment configuration.");
    return jsonResponse({ error: "Service is not configured" }, 503, origin);
  }

  let submitted: unknown;
  try {
    submitted = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid request body" }, 400, origin);
  }

  if (!isRecord(submitted)) {
    return jsonResponse({ error: "Invalid request body" }, 400, origin);
  }

  if (typeof submitted.website === "string" && submitted.website.trim()) {
    return jsonResponse({ message: "Message received" }, 200, origin);
  }

  const name = typeof submitted.nombre === "string" ? submitted.nombre.trim() : "";
  const email = typeof submitted.email === "string" ? submitted.email.trim() : "";
  const subject = typeof submitted.asunto === "string" ? submitted.asunto.trim() : "";
  const message = typeof submitted.mensaje === "string" ? submitted.mensaje.trim() : "";
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  if (
    name.length < 1 || name.length > 100 ||
    !validEmail || email.length > 254 ||
    subject.length < 1 || subject.length > 150 ||
    message.length < 1 || message.length > 5000
  ) {
    return jsonResponse({ error: "Please check the contact form fields." }, 400, origin);
  }

  const supabaseHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };
  const supabaseBaseUrl = supabaseUrl.replace(/\/+$/, "");

  let saved: Response;
  try {
    saved = await fetch(`${supabaseBaseUrl}/rest/v1/contact_submissions`, {
      method: "POST",
      headers: { ...supabaseHeaders, Prefer: "return=minimal" },
      body: JSON.stringify({ name, email, subject, message }),
    });
  } catch (error) {
    console.error("Could not save contact submission.", error);
    return jsonResponse({ error: "Could not save the message." }, 502, origin);
  }

  if (!saved.ok) {
    console.error("Could not save contact submission.", saved.status);
    return jsonResponse({ error: "Could not save the message." }, 502, origin);
  }

  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(email);
  const safeSubject = escapeHtml(subject);
  const safeMessage = escapeHtml(message).replace(/\r?\n/g, "<br>");
  const emailSubject = subject.replace(/[\r\n]+/g, " ");
  const safeText = [
    `Nombre: ${name}`,
    `Correo: ${email}`,
    `Asunto: ${subject}`,
    "",
    message,
  ].join("\n");

  let notification: Response;
  try {
    notification = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: resendFromEmail,
        to: [notificationEmail],
        reply_to: email,
        subject: `Nuevo contacto desde tu CV: ${emailSubject}`,
        text: safeText,
        html: `<h2>Nuevo mensaje desde tu CV</h2><p><strong>Nombre:</strong> ${safeName}</p><p><strong>Correo:</strong> ${safeEmail}</p><p><strong>Asunto:</strong> ${safeSubject}</p><p>${safeMessage}</p>`,
      }),
    });
  } catch (error) {
    console.error("Message was saved, but email notification failed.", error);
    return jsonResponse({ code: "stored_email_failed" }, 502, origin);
  }

  if (!notification.ok) {
    console.error("Message was saved, but email notification failed.", notification.status);
    return jsonResponse({ code: "stored_email_failed" }, 502, origin);
  }

  return jsonResponse({ message: "Message received" }, 200, origin);
});
