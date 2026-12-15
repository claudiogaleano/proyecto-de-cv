const graciasButton = document.getElementById("button-gracias");

if (graciasButton) {
    graciasButton.addEventListener("click", function () {
        const gracias = document.getElementById("gracias");
        if (gracias) {
            gracias.textContent = "Gracias";
        }
    });
}

const formulario = document.getElementById("formulario");

if (formulario) {
    const formStatus = document.getElementById("form-status");
    const submitButton = formulario.querySelector('button[type="submit"]');

    function showStatus(message, state) {
        formStatus.textContent = message;
        formStatus.dataset.state = state;
    }

    const config = window.CONTACT_CONFIG;
    const isConfigured = Boolean(config && config.supabaseUrl && config.supabaseAnonKey);
    const privacyNotice = formulario.querySelector(".contact-privacy");
    privacyNotice.hidden = !isConfigured;

    if (!isConfigured) {
        submitButton.disabled = true;
        showStatus(
            "El formulario está temporalmente deshabilitado. Puedes escribirme a claudioalmagaleano@gmail.com.",
            "error"
        );
    }

    formulario.addEventListener("submit", async function (event) {
        event.preventDefault();

        if (!isConfigured) {
            showStatus("El formulario de contacto todavía no está configurado.", "error");
            return;
        }

        submitButton.disabled = true;
        showStatus("Enviando tu mensaje…", "pending");

        try {
            const response = await fetch(
                `${config.supabaseUrl.replace(/\/+$/, "")}/functions/v1/contact`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        apikey: config.supabaseAnonKey,
                        Authorization: `Bearer ${config.supabaseAnonKey}`
                    },
                    body: JSON.stringify(Object.fromEntries(new FormData(formulario)))
                }
            );

            let result = {};
            try {
                result = await response.json();
            } catch (error) {
                if (response.ok) {
                    throw new Error("El servidor devolvió una respuesta inválida.");
                }
            }

            if (response.status === 502 && result.code === "stored_email_failed") {
                formulario.reset();
                showStatus(
                    "Tu mensaje quedó guardado, pero no se pudo enviar el aviso por correo. Intenta contactarme directamente si es urgente.",
                    "error"
                );
                return;
            }

            if (!response.ok) {
                throw new Error("No se pudo enviar el mensaje.");
            }

            formulario.reset();
            showStatus("¡Gracias! Tu mensaje fue enviado correctamente.", "success");
        } catch (error) {
            console.error("No se pudo enviar el formulario de contacto.", error);
            showStatus("No se pudo enviar tu mensaje. Inténtalo nuevamente más tarde.", "error");
        } finally {
            submitButton.disabled = false;
        }
    });
}
