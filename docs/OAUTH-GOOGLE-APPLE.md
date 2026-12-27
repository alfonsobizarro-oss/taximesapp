# Acceso con Google y Apple (Staff Taximés)

La app ya trae los botones **«Continuar con Google»** y **«Continuar con Apple»**
en las pantallas de acceso y registro, pero **solo aparecen cuando el proveedor
está activado en Supabase**. La app lo comprueba al cargar
(`GET /auth/v1/settings`): si el proveedor está desactivado, o la comprobación
falla, no se muestra ningún botón y el acceso con correo y contraseña sigue
igual que siempre. En cuanto actives un proveedor en Supabase, su botón aparece
solo, sin tocar código ni volver a desplegar.

> **Seguridad — siempre bajo supervisión.** Entrar con Google o Apple no da
> permisos a nadie por sí solo. Una cuenta nueva queda en cola **pendiente**,
> sin rol operativo, hasta que administración la apruebe y la vincule a la
> flota, igual que un registro con correo. Si la persona ya tenía cuenta con
> el mismo correo verificado, Supabase vincula Google/Apple a esa cuenta
> existente y conserva su rol y su estado.

> **Secretos:** el *client secret* de Google y la clave `.p8` de Apple se pegan
> únicamente en el panel de Supabase. Nunca por chat, nunca en este repositorio.

Datos de este proyecto:

| Qué | Valor |
|---|---|
| Proyecto Supabase | `nraqlebivwcgsgtveenz` |
| URL de retorno (callback) de Supabase | `https://nraqlebivwcgsgtveenz.supabase.co/auth/v1/callback` |
| App en producción | `https://taximesapp.taximes.workers.dev` |

---

## 1. Google

### 1.1. Google Cloud Console

1. Entra en [Google Cloud Console](https://console.cloud.google.com/) con tu
   cuenta de Google y crea un proyecto nuevo (por ejemplo, `Taximés`), o usa
   uno existente que controles tú.
2. Ve a **APIs y servicios → Pantalla de consentimiento de OAuth**:
   - Tipo de usuario: **Externo**.
   - Nombre de la aplicación: `Staff Taximés`.
   - Correo de asistencia y correo del desarrollador: tu correo.
   - Guarda y, si te lo pide, **publica** la pantalla de consentimiento
     (estado «En producción»). Mientras esté «En pruebas», solo podrán entrar
     los correos que añadas como usuarios de prueba.
3. Ve a **APIs y servicios → Credenciales → Crear credenciales → ID de
   cliente de OAuth**:
   - Tipo de aplicación: **Aplicación web**.
   - Nombre: `Staff Taximés (Supabase)`.
   - **URI de redireccionamiento autorizado** (exactamente esta, sin barra
     final):
     ```
     https://nraqlebivwcgsgtveenz.supabase.co/auth/v1/callback
     ```
   - Crea la credencial y copia el **ID de cliente** y el **secreto de
     cliente**. No los pegues en ningún chat ni archivo: van directos al paso
     siguiente.

### 1.2. Supabase

1. Abre el [panel de Supabase](https://supabase.com/dashboard), proyecto
   `nraqlebivwcgsgtveenz`.
2. Ve a **Authentication → Providers → Google**.
3. Activa **Enable Sign in with Google**.
4. Pega el **Client ID** y el **Client Secret** de Google.
5. Guarda (**Save**).

Al guardar, el botón «Continuar con Google» aparecerá en la app en la
siguiente carga de la pantalla de acceso.

---

## 2. Apple

> **Requiere Apple Developer Program de pago (99 $/año).** Sin esa suscripción
> activa en tu Apple ID no se puede crear el Services ID ni la clave, y el
> botón de Apple no se puede activar. Google no tiene este requisito.

### 2.1. Apple Developer

1. Entra en [Apple Developer → Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list).
2. **App ID**: crea (o usa) un identificador de tipo **App IDs → App** con la
   capacidad **Sign in with Apple** activada.
3. **Services ID**: crea un identificador de tipo **Services IDs** (por
   ejemplo `com.taximes.staff.web`), actívale **Sign in with Apple** y pulsa
   **Configure**:
   - *Primary App ID*: el App ID del paso anterior.
   - *Domains and Subdomains*: `nraqlebivwcgsgtveenz.supabase.co`
   - *Return URLs* (exactamente esta):
     ```
     https://nraqlebivwcgsgtveenz.supabase.co/auth/v1/callback
     ```
   - Guarda. El identificador de este Services ID es el **Client ID** que
     pide Supabase.
4. **Clave**: ve a **Keys → +**, crea una clave con **Sign in with Apple**
   activado, asociada al App ID, y descárgala: es el archivo **`.p8`**.
   Solo se puede descargar una vez; guárdalo en un sitio seguro, nunca en el
   repositorio ni por chat. Anota también el **Key ID** de esa clave.
5. Tu **Team ID** está en la esquina superior derecha de tu cuenta de Apple
   Developer (o en *Membership details*): son 10 caracteres.

### 2.2. Supabase

1. Panel de Supabase → proyecto `nraqlebivwcgsgtveenz` →
   **Authentication → Providers → Apple**.
2. Activa **Enable Sign in with Apple**.
3. Rellena:
   - **Client ID**: el identificador del Services ID (paso 2.1.3).
   - **Secret Key / clave `.p8`**: el contenido del archivo `.p8` descargado.
   - **Team ID** y **Key ID** si el formulario los pide por separado
     (Supabase genera el secreto de cliente a partir de estos datos).
4. Guarda (**Save**).

Al guardar, el botón «Continuar con Apple» aparecerá en la app en la
siguiente carga. Ojo: Apple solo entrega el nombre de la persona la primera
vez que autoriza; si no llega nombre, la cuenta pendiente se verá como
«Usuario» y administración puede corregirlo al aprobarla.

---

## 3. URL de la app en Supabase (una sola vez)

En el panel de Supabase → **Authentication → URL Configuration**:

- **Site URL**:
  ```
  https://taximesapp.taximes.workers.dev
  ```
- **Redirect URLs**: añade
  ```
  https://taximesapp.taximes.workers.dev/**
  ```
  (La app pide volver a `https://taximesapp.taximes.workers.dev/` tras el
  acceso con Google/Apple; sin esta URL autorizada, Supabase rechaza la
  vuelta.)

No hace falta tocar nada más: ni claves en la app, ni despliegues.

---

## 4. Qué pasa cuando alguien entra con Google o Apple

1. Pulsa el botón, se identifica en Google/Apple y vuelve a la app.
2. **Si ya tenía cuenta** con ese mismo correo verificado, Supabase vincula
   el proveedor a su cuenta y entra con su rol de siempre.
3. **Si es una cuenta nueva**, queda **pendiente, sin permisos ni datos**,
   hasta que administración la apruebe y la vincule a su ficha de flota,
   igual que un registro con correo y contraseña. El nombre de la cola sale
   del nombre de su cuenta de Google (`full_name`) cuando lo hay.
4. Si cancela o algo falla en Google/Apple, vuelve a la pantalla de acceso
   con un mensaje claro y puede entrar con correo y contraseña.

## 5. Comprobación rápida tras activar un proveedor

1. Abre `https://taximesapp.taximes.workers.dev/` en una ventana privada.
2. Debe verse el botón del proveedor activado, bajo el formulario.
3. Entra con una cuenta de prueba: si es nueva, debe quedar pendiente y sin
   acceso a la información hasta aprobarla; si ya existía con ese correo,
   debe entrar con su rol habitual.
4. Si el botón no aparece, revisa que el proveedor quedó activado y guardado
   en Supabase (pasos 1.2 / 2.2) y recarga la página.
