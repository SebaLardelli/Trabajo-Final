# Biblioteca UAI

Catálogo de la Biblioteca Central de la Universidad Abierta Interamericana, sede Rosario. El backend expone el CRUD de libros y de préstamos. Cada pedido pasa por routes, después por middlewares, controllers, services y models. Better Auth guarda usuarios y sesiones en MongoDB. El frontend es un sitio estático de React, con el estado del catálogo y de los préstamos en Redux Toolkit y RTK Query. Habla con la API por `/api` (proxy de Vite en local, rewrite de Render en producción). Un asistente, con LangChain y Groq, consulta esos mismos datos por herramientas.

Hay dos modelos propios. **Libro**: título (texto), autor (texto), páginas (número), fecha de publicación (fecha), disponible (booleano) y tapa (URL de la imagen en el almacenamiento externo). **Préstamo**: alumno, libro, fecha de retiro, fecha límite y estado (activo, vencido o devuelto).

## Integrantes

| Integrante | Modelos |
|---|---|
| Sebastian Lardelli | Libro y préstamo |
| Alvaro Castellarin | Libro y préstamo |

## URLs

| Servicio | URL |
|---|---|
| Frontend (Render Static Site) | https://trabajo-final-1-is5j.onrender.com |
| API, mismo origen | https://trabajo-final-1-is5j.onrender.com/api |

El navegador no llama al backend por su propia URL. El Static Site reescribe `/api/*` hacia el Web Service de este repositorio.

## Stack tecnológico

| Capa | Tecnología |
|---|---|
| Lenguaje | TypeScript 5.9 en backend y frontend |
| Backend | Node.js 22, Express 5, Mongoose 9, Zod 4 |
| Base de datos | MongoDB Atlas |
| Autenticación | Better Auth 1.7 (email y contraseña, GitHub, Google y plugin `admin` para roles y sesiones) |
| Frontend | React 19, Vite 8, React Router 7, React Hook Form 7 con Zod, Tailwind CSS 4 |
| Estado global | Redux Toolkit y RTK Query |
| Asistente | LangChain 1.6 con Groq (`openai/gpt-oss-20b`), respuesta por SSE |
| Imágenes | Multer (recepción en memoria), sharp (WebP y miniaturas) y AWS SDK v3 para almacenamiento compatible con S3 (Cloudflare R2, Supabase Storage o Amazon S3) |
| Documentación | Swagger 2.0 con swagger-ui-express en `/api/docs` |
| Correo | Nodemailer (SMTP) |
| Despliegue | Render: Web Service para la API y Static Site para el frontend |

## Arquitectura

Monorepo con dos carpetas:

- `backend/`: API REST en capas. `routes` define cada endpoint, `middlewares` verifica la sesión (`authMiddleware`), el rol (`requireRole`) y valida el body o la query con Zod (`validateBody`, `validateQuery`). `controllers` arma la respuesta HTTP, `services` y `lib` tienen la lógica de negocio y `models` son los esquemas de Mongoose. `agent/` tiene el asistente y sus herramientas, que usan los mismos servicios.
- `frontend/`: SPA de React. `pages` son las vistas, `router` define las rutas públicas y privadas (`ProtectedRoute`), `store` tiene Redux Toolkit con RTK Query (`booksApi`, `loansApi`), `schemas` valida los formularios y `lib/auth-client.ts` es el cliente de Better Auth.

Flujo de un pedido: formulario (React Hook Form + Zod) → RTK Query → `/api/...` → route → middlewares (sesión, rol, validación) → controller → service → modelo de Mongoose → MongoDB Atlas. Al terminar, RTK Query invalida la caché y la vista pública se actualiza.

## Requisitos previos

- Node.js 22 o superior y npm.
- Un cluster de MongoDB Atlas (el plan gratuito alcanza) con su cadena de conexión.
- Una OAuth App de GitHub (obligatoria para que arranque el backend).
- Un cliente OAuth de Google (opcional).
- Una clave de API de Groq para el asistente.
- Un servidor SMTP para los avisos y el recupero de contraseña (opcional).

## Cómo correrlo en local

```bash
cd backend
cp .env.example .env
# completar MONGODB_URI, BETTER_AUTH_SECRET, GITHUB_CLIENT_ID y GITHUB_CLIENT_SECRET
npm install
npm run dev
```

En otra terminal:

```bash
cd frontend
npm install
npm run dev
```

Entrar siempre por http://localhost:5173. El frontend no tiene `.env`: llama a `/api` y Vite lo reenvía a `http://localhost:3000`.

Al arrancar, el backend deja fija la cuenta de administrador. El catálogo de ejemplo se carga aparte:

```bash
cd backend
npm run seed
```

El secret se genera con:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### Variables de entorno (`backend/.env`)

| Variable | Para qué |
|---|---|
| `PORT` | Puerto local. En Render no se setea: la plataforma lo inyecta. |
| `NODE_ENV` | `development` en local, `production` en Render. |
| `MONGODB_URI` | URI de Atlas, con usuario, contraseña y nombre de base. No se commitea. |
| `BETTER_AUTH_SECRET` | Firma las cookies de sesión. Uno distinto por entorno, mínimo 32 caracteres. |
| `BETTER_AUTH_URL` | URL pública del **frontend**. Local: `http://localhost:5173`. |
| `GITHUB_CLIENT_ID` | Client ID de la OAuth App de GitHub. |
| `GITHUB_CLIENT_SECRET` | Client secret de la OAuth App de GitHub. |
| `GOOGLE_CLIENT_ID` | Client ID del cliente OAuth de Google. Si falta, el servidor arranca y Google queda desactivado. |
| `GOOGLE_CLIENT_SECRET` | Client secret del cliente OAuth de Google. |
| `STORAGE_ENDPOINT` | Endpoint S3 del almacenamiento de tapas. R2: `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`. Supabase: `https://<PROYECTO>.supabase.co/storage/v1/s3`. Si faltan las variables `STORAGE_*`, el servidor arranca y la carga de tapas responde 503. |
| `STORAGE_REGION` | Región. `auto` en R2; la del proyecto en Supabase o S3 (por ejemplo `us-east-1`). |
| `STORAGE_BUCKET` | Nombre del bucket. |
| `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY` | Claves S3 con permiso de escritura en ese bucket. No se commitean. |
| `STORAGE_PUBLIC_URL` | URL pública de lectura del bucket, sin `/` final. R2: la URL `r2.dev` o un dominio propio. Supabase: `https://<PROYECTO>.supabase.co/storage/v1/object/public/<BUCKET>`. |
| `GROQ_API_KEY` | Clave del asistente. Solo en el backend. Sin ella el servidor no arranca. |
| `GROQ_MODEL` | Modelo de Groq con tool calling. Si falta, usa `openai/gpt-oss-20b`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Correo de los avisos. Si quedan vacías, el aviso igual se guarda en la app. |

Callback de GitHub: `{BETTER_AUTH_URL}/api/auth/callback/github`. Hacen falta dos OAuth Apps, una para local y otra para producción, porque GitHub acepta una sola callback por app.

Callback de Google: `{BETTER_AUTH_URL}/api/auth/callback/google`. Un solo cliente de Google alcanza para local y producción: acepta varias redirect URI.

## Endpoints

La API está documentada con **Swagger 2.0** y se sirve desde el backend:

- Interfaz: `/api/docs` (en producción, https://trabajo-final-1-is5j.onrender.com/api/docs).
- Especificación en JSON: `/api/docs.json`.

La especificación está en `backend/src/docs/swagger.ts`. Para probar rutas privadas desde la interfaz, iniciá sesión en el mismo sitio: la cookie de sesión se manda sola.

| Método | Ruta | Rol |
|---|---|---|
| GET | `/api/books` | público |
| GET | `/api/books/:id` | público |
| POST | `/api/books` | admin |
| PUT | `/api/books/:id` | admin |
| PATCH | `/api/books/:id` | admin |
| DELETE | `/api/books/:id` | admin. Baja lógica: marca `deletedAt` y el libro deja de listarse |
| DELETE | `/api/books/:id?hard=true` | admin. Baja física: borra el documento |
| PATCH | `/api/books/:id/loan` | sesión, con las reglas de préstamo |
| PUT | `/api/books/:id/cover` | admin. Sube o reemplaza la tapa (`multipart/form-data`, campo `cover`) |
| DELETE | `/api/books/:id/cover` | admin. Quita la tapa |
| GET | `/api/loans` | admin |
| GET | `/api/loans/mine` | sesión |
| GET | `/api/loans/:id` | admin |
| POST | `/api/loans` | sesión. El admin puede asignarlo a otro alumno |
| PUT | `/api/loans/:id` | admin (fechas) |
| PATCH | `/api/loans/:id` | admin (fechas) |
| DELETE | `/api/loans/:id` | admin. Baja lógica: el préstamo queda cancelado y deja de listarse |
| DELETE | `/api/loans/:id?hard=true` | admin. Baja física: borra el documento |
| POST | `/api/loans/:id/return` | dueño del préstamo o admin |
| GET | `/api/notices` | sesión |
| POST | `/api/auth/sign-up/email` | público |
| POST | `/api/auth/sign-in/email` | público |
| POST | `/api/auth/sign-in/social` | público |
| GET | `/api/auth/callback/github` | público (OAuth) |
| GET | `/api/auth/callback/google` | público (OAuth) |
| GET | `/api/auth/get-session` | público |
| POST | `/api/auth/sign-out` | sesión |
| POST | `/api/auth/admin/set-role` | admin |
| POST | `/api/auth/admin/list-user-sessions` | admin |
| POST | `/api/auth/admin/revoke-user-session` | admin |
| POST | `/api/agent/chat` | sesión. Respuesta SSE del asistente |

### Tapas de los libros

El admin sube la tapa desde el formulario del libro. La imagen pasa por dos compresiones:

1. En el navegador se achica a 1200 px como máximo y se pasa a WebP antes de subirla, así la subida es rápida (una foto de 4 MB queda en unos 150 KB).
2. En el servidor, con `sharp`, se recorta a 2:3, se convierte a WebP sin metadatos (EXIF, GPS) y se generan dos tamaños: 600×900 para el detalle y 160×240 para las tarjetas del catálogo.

Las dos versiones se suben al almacenamiento de objetos (compatible con S3: Cloudflare R2, Supabase Storage o Amazon S3) con un nombre que incluye el hash del contenido y `Cache-Control: public, max-age=31536000, immutable`, así el navegador no las vuelve a descargar. En MongoDB se guardan solo las URLs (`coverUrl` y `coverThumbUrl`). Al reemplazar o quitar una tapa, o al hacer la baja física del libro, los archivos viejos se borran del bucket.

En el catálogo las tapas cargan en diferido (`loading="lazy"`) y con medidas fijas, así la página no salta. Si un libro no tiene tapa, se muestra el lomo de color con sus iniciales.

#### Almacenamiento en Supabase Storage

El proyecto usa **Supabase Storage** a través de su API compatible con S3. Las imágenes no se guardan en MongoDB ni en el servidor de Render: el backend las sube al bucket y en la base queda solo la URL pública.

Configuración (una sola vez):

1. En Supabase, abrir el proyecto y entrar a **Storage → New bucket**. Crear el bucket `PORTADAS` y marcarlo como **Public**, así las tapas se leen sin autenticación.
2. En **Storage → Settings → S3 Connection**, copiar el **Endpoint** y la **Region**, y crear un par de claves en **New access key**. La clave secreta se ve una sola vez.
3. Completar las variables en `backend/.env` (local) y en **Environment** del Web Service de Render (producción):

| Variable | De dónde sale |
| --- | --- |
| `STORAGE_ENDPOINT` | Endpoint de S3 Connection: `https://<PROYECTO>.storage.supabase.co/storage/v1/s3` |
| `STORAGE_REGION` | Region de S3 Connection (por ejemplo `us-east-2`) |
| `STORAGE_BUCKET` | Nombre exacto del bucket (`PORTADAS`; distingue mayúsculas) |
| `STORAGE_ACCESS_KEY_ID` | Access key ID generada en el paso 2 |
| `STORAGE_SECRET_ACCESS_KEY` | Secret access key generada en el paso 2 |
| `STORAGE_PUBLIC_URL` | `https://<PROYECTO>.supabase.co/storage/v1/object/public/PORTADAS` |

`<PROYECTO>` es el Project ID (Project Settings → General). Las claves nunca se commitean: van solo en `.env` y en Render.

Organización de los archivos en el bucket:

```
PORTADAS/
└── covers/
    └── <id del libro>/
        ├── <hash>.webp         600×900, detalle del libro
        └── <hash>-thumb.webp   160×240, tarjeta del catálogo
```

Administración:

- Las tapas se gestionan desde la app: el admin las sube, reemplaza o quita en el formulario del libro (panel Admin). El servidor borra del bucket los archivos que quedan sin uso.
- El panel de Supabase (Storage → PORTADAS) sirve para ver los archivos y el espacio usado. No conviene borrar ni renombrar archivos a mano, porque MongoDB guarda las URLs y el libro quedaría con la tapa rota. Para sacar una tapa, usar "Quitar tapa" en la app.
- Si faltan las variables `STORAGE_*`, el sistema sigue funcionando: los libros se muestran con el lomo de color y la carga de tapas responde 503.

`GET /api/books` acepta `search`, `available` (`true` o `false`), `faculty`, `career`, `page` y `limit`.

Crear, editar y eliminar un libro o un préstamo es solo del admin. El alumno solo puede alquilar y devolver lo suyo. Crear responde 201. Sin sesión, 401. Sin permiso, 403. Si el id no es un ObjectId, 400. Si el documento no existe, 404. Si Zod rechaza el body, 400. Una ruta `/api` que no existe responde 404 en JSON.

La baja lógica no borra el documento: en el libro setea `deletedAt` y en el préstamo lo deja `cancelled`. `GET /api/books`, `GET /api/books/:id` y el listado de préstamos los excluyen. `?hard=true` hace la baja física. Si el libro tiene ejemplares prestados, las dos bajas responden 409.

Un alumno puede retirar hasta 3 libros, de cualquier carrera. Si tiene uno vencido, no puede pedir otro hasta devolverlo. Esos movimientos quedan en `/api/loans` y los avisos en `/api/notices`.

## Quién entra

El administrador está fijo. No se registra y no se le puede sacar el rol. Al iniciar sesión entra al panel (`/admin`) y solo ve ese panel: libros, préstamos, alumnos, sesiones y el asistente. No usa el catálogo ni alquila. El alumno entra al asistente por `/chat`.

| Rol | Email | Contraseña |
|---|---|---|
| admin | admin@biblioteca.test | Admin1234! |
| user | alumno@biblioteca.test | Alumno1234! |

Todo usuario que se registra recibe el rol `user` (en la app se lo llama "alumno"). El alumno de ejemplo ya está creado: es de Ingeniería en Sistemas Informáticos. Puede alquilar cualquier libro y no puede registrar títulos. Cualquier otro alumno se registra en **Registrarse**:

1. Elige su carrera. Sin eso no se crea la cuenta, tampoco con GitHub o Google.
2. Entra con el email y la contraseña que eligió, o con el mismo GitHub o Google.
3. Abre un libro y lo alquila. No puede dar de alta un título: eso lo hace el administrador.
4. En **Alquilados** ve el listado de los libros que pidió, con la fecha en que los retiró y la fecha límite. También le aparece un resumen arriba del catálogo. En **Avisos** ve el retiro, la devolución y si un libro está vencido.

## Deploy en Render

1. En Atlas, Network Access → Add IP Address → `0.0.0.0/0`. Las IPs de Render cambian, no se pueden listar.
2. Backend, New → Web Service, con este repositorio. Root Directory `backend`. Build: `npm install --include=dev && npm run build`. Start: `npm start`. Variables: `NODE_ENV=production`, `NODE_VERSION=22`, `MONGODB_URI`, un `BETTER_AUTH_SECRET` nuevo, `BETTER_AUTH_URL=https://trabajo-final-1-is5j.onrender.com`, los GitHub de la OAuth App de ese frontend, `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, `GROQ_API_KEY` y `GROQ_MODEL=openai/gpt-oss-20b`.
3. Frontend, New → Static Site. Root Directory `frontend`. Build: `npm install && npm run build`. Publish Directory `dist`. `NODE_VERSION=22`.
4. Rewrites del Static Site, en este orden. El destino de `/api/*` es la URL del Web Service del paso 2, no la de otro trabajo:

| Source | Destination | Action |
|---|---|---|
| `/api/*` | `https://<web-service-del-final>.onrender.com/api/*` | Rewrite |
| `/*` | `/index.html` | Rewrite |

5. Verificar `https://trabajo-final-1-is5j.onrender.com/api/auth/ok` → `{ "ok": true }`.
6. Probar el login con GitHub y con Google desde la URL del frontend. Los callbacks son `https://trabajo-final-1-is5j.onrender.com/api/auth/callback/github` y `https://trabajo-final-1-is5j.onrender.com/api/auth/callback/google`.

En el plan gratuito de Render el backend se apaga si pasa un rato sin visitas. La primera vez que alguien entra después puede tardar cerca de un minuto en cargar.
