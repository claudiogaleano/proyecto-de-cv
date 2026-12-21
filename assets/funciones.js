const menuToggle = document.getElementById("check");
const primaryNavigation = document.getElementById("primary-nav");

if (menuToggle && primaryNavigation) {
    function updateMenuState() {
        menuToggle.setAttribute("aria-expanded", String(menuToggle.checked));
        menuToggle.setAttribute(
            "aria-label",
            menuToggle.checked ? "Cerrar menú de navegación" : "Abrir menú de navegación"
        );
    }

    menuToggle.addEventListener("change", updateMenuState);
    primaryNavigation.querySelectorAll("a").forEach(function (link) {
        link.addEventListener("click", function () {
            menuToggle.checked = false;
            updateMenuState();
        });
    });

    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && menuToggle.checked) {
            menuToggle.checked = false;
            updateMenuState();
            menuToggle.focus();
        }
    });

    updateMenuState();
}

const printResumeButton = document.getElementById("print-resume");

if (printResumeButton) {
    printResumeButton.addEventListener("click", function () {
        window.print();
    });
}

const graciasButton = document.getElementById("button-gracias");

if (graciasButton) {
    graciasButton.addEventListener("click", function () {
        const gracias = document.getElementById("gracias");
        if (gracias) {
            gracias.textContent = "Gracias";
        }
    });
}

const experienceCards = document.querySelectorAll(".experience-card");

experienceCards.forEach(function (card) {
    const front = card.querySelector(".experience-card__front");
    const back = card.querySelector(".experience-card__back");
    const toggleButtons = card.querySelectorAll(".experience-card__toggle");

    function setActiveFace(showBack) {
        front.setAttribute("aria-hidden", String(showBack));
        back.setAttribute("aria-hidden", String(!showBack));
        front.inert = showBack;
        back.inert = !showBack;
        toggleButtons.forEach(function (button) {
            button.setAttribute("aria-expanded", String(showBack));
        });
    }

    card.addEventListener("mouseenter", function () {
        if (!card.classList.contains("is-showing-front")) {
            setActiveFace(true);
        }
    });

    card.addEventListener("mouseleave", function () {
        card.classList.remove("is-showing-front");
        setActiveFace(
            card.classList.contains("is-flipped") || back.contains(document.activeElement)
        );
    });

    card.addEventListener("focusin", function (event) {
        if (back.contains(event.target)) {
            card.classList.add("is-flipped");
            setActiveFace(true);
        }
    });

    card.addEventListener("click", function (event) {
        const button = event.target instanceof Element
            ? event.target.closest(".experience-card__toggle")
            : null;

        if (!button) {
            return;
        }

        const showBack = front.contains(button);
        card.classList.toggle("is-flipped", showBack);
        card.classList.toggle("is-showing-front", !showBack);
        setActiveFace(showBack);

        const targetFace = showBack ? back : front;
        const targetButton = targetFace.querySelector(".experience-card__toggle");
        targetButton.focus();
    });
});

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

            if (response.status === 429) {
                showStatus(
                    "Alcanzaste el límite de 3 mensajes cada 15 minutos. Intentá nuevamente más tarde.",
                    "error"
                );
                return;
            }

            if (response.status === 400) {
                showStatus(
                    "Revisá los campos y que el mensaje tenga al menos 10 caracteres.",
                    "error"
                );
                return;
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
            if (
                window.turnstile &&
                typeof window.turnstile.reset === "function"
            ) {
                window.turnstile.reset();
            }

            submitButton.disabled = false;
        }
    });
}
