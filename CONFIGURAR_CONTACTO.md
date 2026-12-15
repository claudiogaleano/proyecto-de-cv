# Configurar el formulario de contacto

El sitio usa GitHub Pages para alojar la página, Supabase para guardar los mensajes y Resend para enviar avisos a `claudioalbertogaleano@hotmail.com`. El formulario no quedará operativo hasta completar la configuración de Supabase y Resend indicada abajo.

## Publicar gratis en GitHub Pages

1. En el repositorio, abre **Settings → Pages** y selecciona **GitHub Actions** como origen.
2. Al integrar estos cambios en `master`, el workflow `.github/workflows/deploy-pages.yml` publica el sitio en `https://claudiogaleano.github.io/proyecto-de-cv/`.
3. La primera publicación puede tardar unos minutos. El repositorio es público, por lo que GitHub Pages puede alojarlo gratis.

## Preparar Supabase

1. Crea un proyecto gratuito de Supabase y copia su **Project URL** y su clave pública **anon/publishable** desde **Project Settings → API**.
2. Abre **SQL Editor**, ejecuta el contenido de `supabase/migrations/20261215070000_create_contact_submissions.sql`. La tabla tiene RLS habilitado y no concede acceso a visitantes; la función de servidor es quien guarda los datos.
3. Instala la CLI de Supabase, inicia sesión y vincula el proyecto:

   ```text
   supabase login
   supabase link --project-ref TU_PROJECT_REF
   supabase functions deploy contact
   ```

4. En **Project Settings → Edge Functions → Secrets**, configura:
   - `RESEND_API_KEY`: clave privada de Resend.
   - `RESEND_FROM_EMAIL`: remitente de un dominio verificado en Resend, por ejemplo `CV <contacto@tudominio.com>`.
   - `CONTACT_NOTIFICATION_EMAIL`: `claudioalbertogaleano@hotmail.com` (también es el valor predeterminado del código).
   - `ALLOWED_ORIGINS`: `https://claudiogaleano.github.io`. Para pruebas locales, añade `http://127.0.0.1:18765`, separado por coma.

   Supabase proporciona `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` a la función. No los copies al código del sitio.

## Conectar la página con Supabase

Edita `assets/contact-config.js` con el Project URL y la clave pública anon/publishable:

```js
window.CONTACT_CONFIG = Object.freeze({
    supabaseUrl: "https://TU_PROJECT_REF.supabase.co",
    supabaseAnonKey: "TU_CLAVE_PUBLICA_ANON"
});
```

La URL y la clave pública pueden estar en el sitio. **Nunca** pongas en ese archivo la clave `service_role`, una clave de Resend ni otro secreto. La función valida los campos, filtra el origen permitido, usa un campo trampa contra bots, guarda cada mensaje y luego envía el aviso por correo. Si el correo falla después de guardar, el formulario informa que el mensaje se guardó pero que el aviso no pudo enviarse.

Para que Resend entregue correos a cualquier destinatario, verifica un dominio de envío y úsalo en `RESEND_FROM_EMAIL`. La clave de Resend solo se guarda en los secretos de Supabase.
