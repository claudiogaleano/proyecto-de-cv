# Configurar el formulario de contacto

El sitio usa GitHub Pages, Supabase y Resend para guardar los mensajes y enviar avisos a `claudioalbertogaleano@hotmail.com`. El formulario solo queda operativo después de crear el proyecto, cargar la migración y guardar los secretos del servidor.

## Publicar gratis en GitHub Pages

1. En el repositorio, abre **Settings → Pages** y selecciona **GitHub Actions** como origen.
2. Al integrar estos cambios en `master`, el workflow `.github/workflows/deploy-pages.yml` publica el sitio en `https://claudiogaleano.github.io/proyecto-de-cv/`.
3. La primera publicación puede tardar unos minutos. El repositorio es público, por lo que GitHub Pages puede alojarlo gratis.

## Preparar Supabase y Turnstile

1. Crea un proyecto de Supabase y copia su **Project URL** y clave pública **anon/publishable** desde **Project Settings → API**.
2. Crea un widget de Cloudflare Turnstile autorizado para `claudiogaleano.github.io`. La site key ya está en `index.html`; copia la **secret key** del widget para guardarla como secreto en Supabase.
3. Instala la CLI de Supabase, inicia sesión y vincula el proyecto:

   ```text
   supabase login
   supabase link --project-ref TU_PROJECT_REF
   supabase db push
   supabase functions deploy contact
   ```

   `supabase db push` aplica las migraciones versionadas. Estas crean la tabla `contact_messages` y el limitador de solicitudes; RLS está habilitado y el acceso queda reservado a la función del servidor.
4. En **Project Settings → Edge Functions → Secrets**, configura:
   - `RESEND_API_KEY`: clave privada de Resend.
   - `CONTACT_FROM_EMAIL`: remitente de un dominio verificado en Resend, por ejemplo `CV <contacto@tudominio.com>`.
   - `CONTACT_TO_EMAIL`: `claudioalbertogaleano@hotmail.com`.
   - `ALLOWED_ORIGIN`: `https://claudiogaleano.github.io` (un único origen, sin barra final).
   - `TURNSTILE_SECRET_KEY`: secret key privada del widget Turnstile.
   - `CONTACT_RATE_LIMIT_SECRET`: valor aleatorio y privado de al menos 32 bytes, usado para seudonimizar la IP en el limitador.

   Supabase proporciona `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` a la función. No los copies al código del sitio ni los publiques en GitHub. No configures estos secretos en el navegador.

## Conectar la página con Supabase

`assets/contact-config.js` ya contiene el Project URL y la clave pública publishable del proyecto. Si cambias de proyecto, actualiza ambos valores:

```js
window.CONTACT_CONFIG = Object.freeze({
    supabaseUrl: "https://TU_PROJECT_REF.supabase.co",
    supabaseAnonKey: "TU_CLAVE_PUBLICA_ANON"
});
```

La URL y la clave publishable pueden estar en el sitio. **Nunca** pongas en ese archivo la clave `service_role`, la secret key de Turnstile, una clave de Resend ni otro secreto. La función verifica Turnstile, valida los campos y el origen, limita los envíos a 3 por IP seudonimizada cada 15 minutos, guarda el mensaje y envía el aviso por correo. Si falla el correo después de guardar el mensaje, el formulario informa que se guardó, pero que no se pudo enviar el aviso.

Para que Resend entregue correos, verifica un dominio de envío y úsalo en `CONTACT_FROM_EMAIL`. La clave de Resend y las claves secretas solo se guardan en los secretos de Supabase.
