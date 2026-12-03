// Especificación Swagger 2.0 de la API. Se sirve en /api/docs (interfaz) y /api/docs.json (JSON).
// La sesión viaja en la cookie de Better Auth: para probar rutas privadas desde la interfaz,
// iniciá sesión en el mismo navegador y las cookies se mandan solas.

type Json = Record<string, unknown>;

const ref = (name: string): Json => ({ $ref: `#/definitions/${name}` });

const errorResponse = (description: string): Json => ({ description, schema: ref("Error") });
const validationResponse: Json = { description: "Datos inválidos (validación de Zod o id que no es ObjectId)", schema: ref("ValidationError") };
const r401 = errorResponse("Sin sesión");
const r403 = errorResponse("Sin permisos para esta acción");
const r404 = errorResponse("Recurso inexistente");
const r409 = errorResponse("Conflicto con el estado actual (por ejemplo, ejemplares prestados)");
const r500 = errorResponse("Error interno");

const session = [{ cookieSession: [] }];

const idParam = (what: string): Json => ({ name: "id", in: "path", required: true, type: "string", description: `ObjectId del ${what}` });
const hardParam: Json = {
  name: "hard",
  in: "query",
  required: false,
  type: "string",
  enum: ["true"],
  description: "Con `true` hace la baja física (borra el documento). Sin el parámetro, la baja es lógica.",
};
const pageParam: Json = { name: "page", in: "query", required: false, type: "integer", minimum: 1, default: 1 };
const body = (schema: Json, description = "Cuerpo del pedido"): Json => ({ name: "body", in: "body", required: true, description, schema });

const authEndpoint = (summary: string, schema: Json | null, description = ""): Json => ({
  post: {
    tags: ["Autenticación"],
    summary,
    description,
    parameters: schema ? [body(schema)] : [],
    responses: { 200: { description: "OK" }, 400: errorResponse("Datos inválidos"), 401: errorResponse("Credenciales inválidas o sin sesión") },
  },
});

export const swaggerSpec: Json = {
  swagger: "2.0",
  info: {
    title: "Biblioteca UAI API",
    version: "1.0.0",
    description:
      "API REST del catálogo y los préstamos de la Biblioteca UAI, sede Rosario. " +
      "Las rutas privadas usan la cookie de sesión de Better Auth: iniciá sesión en este mismo sitio y los pedidos la incluyen solos. " +
      "Respuestas de error: `{ success: false, error: { message, details? } }`.",
  },
  basePath: "/api",
  schemes: ["https", "http"],
  consumes: ["application/json"],
  produces: ["application/json"],
  securityDefinitions: {
    cookieSession: {
      type: "apiKey",
      in: "header",
      name: "Cookie",
      description: "Cookie `better-auth.session_token` que deja el inicio de sesión. El navegador la envía automáticamente.",
    },
  },
  tags: [
    { name: "Libros", description: "CRUD del catálogo. Escritura solo para admin." },
    { name: "Préstamos", description: "CRUD de préstamos. El alumno solo ve y devuelve los suyos." },
    { name: "Avisos", description: "Avisos de retiro, devolución y vencimiento del alumno." },
    { name: "Asistente", description: "Agente LLM que consulta los datos por herramientas." },
    { name: "Autenticación", description: "Rutas de Better Auth (registro, sesión, roles y sesiones)." },
  ],
  paths: {
    "/books": {
      get: {
        tags: ["Libros"],
        summary: "Listar libros (paginado)",
        description: "Público. Excluye los libros con baja lógica.",
        parameters: [
          pageParam,
          { name: "limit", in: "query", required: false, type: "integer", minimum: 1, maximum: 500, default: 8 },
          { name: "search", in: "query", required: false, type: "string", description: "Busca en título, autor, carrera y facultad" },
          { name: "available", in: "query", required: false, type: "string", enum: ["true", "false"], description: "En sala (`true`) o prestado (`false`)" },
          { name: "faculty", in: "query", required: false, type: "string" },
          { name: "career", in: "query", required: false, type: "string" },
          { name: "sort", in: "query", required: false, type: "string", enum: ["title", "author", "career", "pages", "publishedAt", "copies", "onLoan", "left"] },
          { name: "dir", in: "query", required: false, type: "string", enum: ["asc", "desc"] },
        ],
        responses: { 200: { description: "Página de libros", schema: ref("BookPage") }, 400: validationResponse, 500: r500 },
      },
      post: {
        tags: ["Libros"],
        summary: "Crear libro",
        security: session,
        parameters: [body(ref("BookInput"))],
        responses: { 201: { description: "Libro creado", schema: ref("Book") }, 400: validationResponse, 401: r401, 403: r403, 409: r409, 500: r500 },
      },
    },
    "/books/{id}": {
      get: {
        tags: ["Libros"],
        summary: "Obtener libro por id",
        parameters: [idParam("libro")],
        responses: { 200: { description: "Libro", schema: ref("Book") }, 400: validationResponse, 404: r404, 500: r500 },
      },
      put: {
        tags: ["Libros"],
        summary: "Modificar libro",
        security: session,
        parameters: [idParam("libro"), body(ref("BookUpdate"))],
        responses: { 200: { description: "Libro actualizado", schema: ref("Book") }, 400: validationResponse, 401: r401, 403: r403, 404: r404, 500: r500 },
      },
      patch: {
        tags: ["Libros"],
        summary: "Modificar parcialmente un libro",
        security: session,
        parameters: [idParam("libro"), body(ref("BookUpdate"))],
        responses: { 200: { description: "Libro actualizado", schema: ref("Book") }, 400: validationResponse, 401: r401, 403: r403, 404: r404, 500: r500 },
      },
      delete: {
        tags: ["Libros"],
        summary: "Eliminar libro (baja lógica o física)",
        description: "La baja lógica setea `deletedAt` y el libro deja de listarse. Con `?hard=true` se borra el documento.",
        security: session,
        parameters: [idParam("libro"), hardParam],
        responses: { 204: { description: "Eliminado" }, 400: validationResponse, 401: r401, 403: r403, 404: r404, 409: r409, 500: r500 },
      },
    },
    "/books/{id}/loan": {
      patch: {
        tags: ["Libros"],
        summary: "Retirar o devolver un ejemplar propio",
        description: "`available: false` retira un ejemplar; `available: true` devuelve el ejemplar propio.",
        security: session,
        parameters: [idParam("libro"), body({ type: "object", required: ["available"], properties: { available: { type: "boolean" } } })],
        responses: { 200: { description: "Libro con el stock actualizado", schema: ref("Book") }, 400: validationResponse, 401: r401, 404: r404, 409: r409, 500: r500 },
      },
    },
    "/books/{id}/cover": {
      put: {
        tags: ["Libros"],
        summary: "Subir o reemplazar la tapa (admin)",
        description:
          "multipart/form-data con el archivo en el campo `cover` (JPG, PNG, WebP o AVIF, hasta 5 MB). " +
          "El servidor la recorta a 2:3, la convierte a WebP sin metadatos y genera dos tamaños (600×900 y 160×240). " +
          "Los sube al almacenamiento de objetos con caché de un año y en la base guarda solo las URLs (`coverUrl`, `coverThumbUrl`). " +
          "La tapa anterior se borra del almacenamiento.",
        security: session,
        consumes: ["multipart/form-data"],
        parameters: [idParam("libro"), { name: "cover", in: "formData", required: true, type: "file", description: "Imagen de la tapa" }],
        responses: {
          200: { description: "Libro con las URLs de la tapa", schema: ref("Book") },
          400: validationResponse,
          401: r401,
          403: r403,
          404: r404,
          500: r500,
          503: errorResponse("El almacenamiento de imágenes no está configurado"),
        },
      },
      delete: {
        tags: ["Libros"],
        summary: "Quitar la tapa (admin)",
        description: "Pone `coverUrl` y `coverThumbUrl` en null y borra los archivos del almacenamiento.",
        security: session,
        parameters: [idParam("libro")],
        responses: { 200: { description: "Libro sin tapa", schema: ref("Book") }, 400: validationResponse, 401: r401, 403: r403, 404: r404, 500: r500 },
      },
    },
    "/loans": {
      get: {
        tags: ["Préstamos"],
        summary: "Listar préstamos (paginado, admin)",
        security: session,
        parameters: [
          { name: "status", in: "query", required: false, type: "string", enum: ["active", "overdue", "returned"] },
          pageParam,
          { name: "limit", in: "query", required: false, type: "integer", minimum: 1, maximum: 50, default: 10 },
        ],
        responses: { 200: { description: "Página de préstamos", schema: ref("LoanPage") }, 400: validationResponse, 401: r401, 403: r403, 500: r500 },
      },
      post: {
        tags: ["Préstamos"],
        summary: "Crear préstamo",
        description: "El alumno retira para sí mismo. El admin puede indicar `userId` y las fechas.",
        security: session,
        parameters: [body(ref("LoanInput"))],
        responses: { 201: { description: "Préstamo creado", schema: ref("Loan") }, 400: validationResponse, 401: r401, 403: r403, 404: r404, 409: r409, 500: r500 },
      },
    },
    "/loans/summary": {
      get: {
        tags: ["Préstamos"],
        summary: "Resumen de stock y préstamos (admin)",
        security: session,
        responses: { 200: { description: "Resumen", schema: ref("LoanSummary") }, 401: r401, 403: r403, 500: r500 },
      },
    },
    "/loans/mine": {
      get: {
        tags: ["Préstamos"],
        summary: "Préstamos del usuario en sesión",
        security: session,
        responses: {
          200: { description: "Préstamos propios", schema: { type: "object", properties: { data: { type: "array", items: ref("Loan") } } } },
          401: r401,
          500: r500,
        },
      },
    },
    "/loans/{id}": {
      get: {
        tags: ["Préstamos"],
        summary: "Obtener préstamo por id (admin)",
        security: session,
        parameters: [idParam("préstamo")],
        responses: { 200: { description: "Préstamo", schema: ref("Loan") }, 400: validationResponse, 401: r401, 403: r403, 404: r404, 500: r500 },
      },
      put: {
        tags: ["Préstamos"],
        summary: "Modificar fechas del préstamo (admin)",
        security: session,
        parameters: [idParam("préstamo"), body(ref("LoanUpdate"))],
        responses: { 200: { description: "Préstamo actualizado", schema: ref("Loan") }, 400: validationResponse, 401: r401, 403: r403, 404: r404, 500: r500 },
      },
      patch: {
        tags: ["Préstamos"],
        summary: "Modificar fechas del préstamo (admin)",
        security: session,
        parameters: [idParam("préstamo"), body(ref("LoanUpdate"))],
        responses: { 200: { description: "Préstamo actualizado", schema: ref("Loan") }, 400: validationResponse, 401: r401, 403: r403, 404: r404, 500: r500 },
      },
      delete: {
        tags: ["Préstamos"],
        summary: "Eliminar préstamo (baja lógica o física, admin)",
        description: "La baja lógica deja el préstamo `cancelled` y fuera de los listados. Con `?hard=true` se borra el documento.",
        security: session,
        parameters: [idParam("préstamo"), hardParam],
        responses: { 204: { description: "Eliminado" }, 400: validationResponse, 401: r401, 403: r403, 404: r404, 500: r500 },
      },
    },
    "/loans/{id}/return": {
      post: {
        tags: ["Préstamos"],
        summary: "Devolver un préstamo",
        description: "Lo puede hacer el dueño del préstamo o el admin.",
        security: session,
        parameters: [idParam("préstamo")],
        responses: { 200: { description: "Préstamo devuelto", schema: ref("Loan") }, 400: validationResponse, 401: r401, 403: r403, 404: r404, 500: r500 },
      },
    },
    "/notices": {
      get: {
        tags: ["Avisos"],
        summary: "Avisos del usuario en sesión",
        security: session,
        responses: {
          200: { description: "Avisos", schema: { type: "object", properties: { data: { type: "array", items: ref("Notice") } } } },
          401: r401,
          500: r500,
        },
      },
    },
    "/notices/unread": {
      get: {
        tags: ["Avisos"],
        summary: "Cantidad de avisos sin leer",
        security: session,
        responses: { 200: { description: "Cantidad", schema: { type: "object", properties: { count: { type: "integer" } } } }, 401: r401, 500: r500 },
      },
    },
    "/notices/read": {
      post: {
        tags: ["Avisos"],
        summary: "Marcar avisos como leídos",
        description: "Sin `ids` marca todos.",
        security: session,
        parameters: [body({ type: "object", properties: { ids: { type: "array", maxItems: 100, items: { type: "string" } } } })],
        responses: { 204: { description: "Avisos marcados" }, 400: validationResponse, 401: r401, 500: r500 },
      },
    },
    "/agent/chat": {
      post: {
        tags: ["Asistente"],
        summary: "Preguntar al asistente",
        description:
          "Responde como Server-Sent Events (`text/event-stream`): eventos `token` con `{ text }`, `error` con `{ message }` y `done` al final.",
        security: session,
        produces: ["text/event-stream"],
        parameters: [body({ type: "object", required: ["message"], properties: { message: { type: "string", minLength: 1, maxLength: 1000 } } })],
        responses: { 200: { description: "Stream SSE con la respuesta" }, 400: validationResponse, 401: r401 },
      },
    },
    "/auth/sign-up/email": authEndpoint("Registrarse con email", ref("SignUpInput"), "Crea el usuario con rol `user`. La carrera es obligatoria."),
    "/auth/sign-in/email": authEndpoint("Iniciar sesión con email", ref("SignInInput"), "Deja la cookie de sesión."),
    "/auth/sign-in/social": authEndpoint(
      "Iniciar sesión o registrarse con GitHub o Google",
      ref("SocialSignInInput"),
      "Devuelve la URL del proveedor. Si la cuenta no existe y no se pidió el alta, vuelve con `error=signup_disabled`.",
    ),
    "/auth/sign-out": authEndpoint("Cerrar sesión", { type: "object" }),
    "/auth/get-session": {
      get: {
        tags: ["Autenticación"],
        summary: "Sesión actual",
        description: "Devuelve `null` si no hay sesión.",
        responses: { 200: { description: "Sesión y usuario, o null" } },
      },
    },
    "/auth/callback/{provider}": {
      get: {
        tags: ["Autenticación"],
        summary: "Callback OAuth de GitHub o Google",
        parameters: [{ name: "provider", in: "path", required: true, type: "string", enum: ["github", "google"] }],
        responses: { 302: { description: "Redirige al frontend" } },
      },
    },
    "/auth/admin/list-users": {
      get: {
        tags: ["Autenticación"],
        summary: "Listar usuarios (admin)",
        security: session,
        parameters: [{ name: "limit", in: "query", required: false, type: "integer" }],
        responses: { 200: { description: "Usuarios" }, 401: r401, 403: r403 },
      },
    },
    "/auth/admin/set-role": authEndpoint("Cambiar el rol de un usuario (admin)", {
      type: "object",
      required: ["userId", "role"],
      properties: { userId: { type: "string" }, role: { type: "string", enum: ["user", "admin"] } },
    }),
    "/auth/admin/list-user-sessions": authEndpoint("Listar sesiones de un usuario (admin)", {
      type: "object",
      required: ["userId"],
      properties: { userId: { type: "string" } },
    }),
    "/auth/admin/revoke-user-session": authEndpoint("Revocar una sesión (admin)", {
      type: "object",
      required: ["sessionToken"],
      properties: { sessionToken: { type: "string" } },
    }),
  },
  definitions: {
    Error: {
      type: "object",
      properties: {
        success: { type: "boolean", example: false },
        error: { type: "object", properties: { message: { type: "string" } } },
      },
    },
    ValidationError: {
      type: "object",
      properties: {
        success: { type: "boolean", example: false },
        error: {
          type: "object",
          properties: {
            message: { type: "string", example: "Los datos enviados no son validos" },
            details: { type: "object", additionalProperties: { type: "array", items: { type: "string" } } },
          },
        },
      },
    },
    PageMeta: {
      type: "object",
      properties: { total: { type: "integer" }, page: { type: "integer" }, limit: { type: "integer" }, totalPages: { type: "integer" } },
    },
    BookInput: {
      type: "object",
      required: ["title", "author", "pages", "publishedAt", "faculty", "career"],
      properties: {
        title: { type: "string", maxLength: 160, example: "Contratos" },
        author: { type: "string", maxLength: 120, example: "Atilio Aníbal Alterini" },
        pages: { type: "integer", minimum: 1, maximum: 20000, example: 860 },
        publishedAt: { type: "string", format: "date", example: "1998-03-01" },
        available: { type: "boolean", default: true },
        copies: { type: "integer", minimum: 0, maximum: 99, default: 1 },
        faculty: { type: "string", maxLength: 80, example: "Derecho y Ciencias Políticas" },
        career: { type: "string", maxLength: 140, example: "Abogacía" },
      },
    },
    BookUpdate: {
      type: "object",
      description: "Mismos campos que BookInput, todos opcionales.",
      properties: {
        title: { type: "string", maxLength: 160 },
        author: { type: "string", maxLength: 120 },
        pages: { type: "integer", minimum: 1, maximum: 20000 },
        publishedAt: { type: "string", format: "date" },
        available: { type: "boolean" },
        copies: { type: "integer", minimum: 0, maximum: 99 },
        faculty: { type: "string", maxLength: 80 },
        career: { type: "string", maxLength: 140 },
      },
    },
    Book: {
      type: "object",
      properties: {
        _id: { type: "string" },
        title: { type: "string" },
        author: { type: "string" },
        pages: { type: "integer" },
        publishedAt: { type: "string", format: "date-time" },
        available: { type: "boolean" },
        copies: { type: "integer" },
        onLoan: { type: "integer" },
        faculty: { type: "string" },
        career: { type: "string" },
        coverUrl: { type: "string", format: "uri", "x-nullable": true, description: "Tapa 600×900 en WebP" },
        coverThumbUrl: { type: "string", format: "uri", "x-nullable": true, description: "Miniatura 160×240 en WebP" },
        deletedAt: { type: "string", format: "date-time", "x-nullable": true },
        createdAt: { type: "string", format: "date-time" },
        updatedAt: { type: "string", format: "date-time" },
      },
    },
    BookPage: { type: "object", properties: { data: { type: "array", items: ref("Book") }, meta: ref("PageMeta") } },
    LoanInput: {
      type: "object",
      required: ["bookId"],
      properties: {
        bookId: { type: "string" },
        userId: { type: "string", description: "Solo admin: alumno al que se asigna" },
        startDate: { type: "string", format: "date", example: "2026-12-01" },
        dueDate: { type: "string", format: "date", example: "2026-12-15" },
      },
    },
    LoanUpdate: {
      type: "object",
      required: ["startDate", "dueDate"],
      properties: { startDate: { type: "string", format: "date" }, dueDate: { type: "string", format: "date" } },
    },
    Loan: {
      type: "object",
      properties: {
        _id: { type: "string" },
        bookId: { type: "string" },
        title: { type: "string" },
        userId: { type: "string" },
        userName: { type: "string" },
        userEmail: { type: "string" },
        userCareer: { type: "string" },
        startDate: { type: "string", format: "date" },
        dueDate: { type: "string", format: "date" },
        returnedAt: { type: "string", format: "date-time", "x-nullable": true },
        status: { type: "string", enum: ["active", "overdue", "returned", "cancelled"] },
      },
    },
    LoanPage: { type: "object", properties: { data: { type: "array", items: ref("Loan") }, meta: ref("PageMeta") } },
    LoanSummary: {
      type: "object",
      properties: {
        titles: { type: "integer" },
        copies: { type: "integer" },
        onLoan: { type: "integer" },
        inRoom: { type: "integer" },
        active: { type: "integer" },
        overdue: { type: "integer" },
        returned: { type: "integer" },
      },
    },
    Notice: {
      type: "object",
      properties: {
        _id: { type: "string" },
        kind: { type: "string", enum: ["loan", "returned", "overdue", "updated"] },
        title: { type: "string" },
        body: { type: "string" },
        read: { type: "boolean" },
        createdAt: { type: "string", format: "date-time" },
      },
    },
    SignUpInput: {
      type: "object",
      required: ["name", "email", "password", "career"],
      properties: {
        name: { type: "string" },
        email: { type: "string", format: "email" },
        password: { type: "string", minLength: 8 },
        career: { type: "string", example: "Ingeniería en Sistemas Informáticos" },
        faculty: { type: "string" },
      },
    },
    SignInInput: {
      type: "object",
      required: ["email", "password"],
      properties: { email: { type: "string", format: "email" }, password: { type: "string" } },
    },
    SocialSignInInput: {
      type: "object",
      required: ["provider"],
      properties: {
        provider: { type: "string", enum: ["github", "google"] },
        callbackURL: { type: "string" },
        errorCallbackURL: { type: "string" },
        requestSignUp: { type: "boolean", description: "Pedir el alta si la cuenta no existe" },
        additionalData: { type: "object", properties: { career: { type: "string" }, faculty: { type: "string" } } },
      },
    },
  },
};
