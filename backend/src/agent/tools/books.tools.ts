import { tool, type ToolRuntime } from "langchain";
import { z } from "zod";
import { listBooksQuerySchema, createBookSchema } from "../../schemas/book.schema.js";
import { BookError, createBook, deleteBook, getBook, listBooks, updateBook } from "../../services/books.service.js";
import { AgentContext, isAdmin } from "../context.js";

function withoutNulls<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item != null)) as Partial<T>;
}

function toPublic(book: { _id: unknown; title: string; author: string; career: string; faculty: string; pages: number; available: boolean; copies: number; onLoan: number }) {
  return {
    id: String(book._id),
    titulo: book.title,
    autor: book.author,
    carrera: book.career,
    facultad: book.faculty,
    hojas: book.pages,
    paginas: book.pages,
    enSala: book.available,
    ejemplares: book.copies,
    prestados: book.onLoan,
    disponibles: Math.max(0, book.copies - book.onLoan),
  };
}

const listSchema = z.object({
  search: z.string().max(120).nullish().describe("Texto en título, autor, carrera o facultad"),
  career: z.string().max(140).nullish().describe("Carrera, por ejemplo Ingeniería en Sistemas"),
  faculty: z.string().max(80).nullish().describe("Facultad"),
  available: z.boolean().nullish().describe("true si hay ejemplares en sala"),
});

export const listBooksTool = tool(
  async (args) => {
    const clean = withoutNulls(args);
    const query = listBooksQuerySchema.parse({
      ...clean,
      available: clean.available === true ? "true" : clean.available === false ? "false" : undefined,
      page: 1,
      limit: 20,
    });
    console.info(`[⑥ tool] list_books args ${JSON.stringify(query)}`);
    const { data, meta } = await listBooks(query);
    console.info(`[⑥ tool] list_books → ${data.length} de ${meta.total} libros`);
    return JSON.stringify({ total: meta.total, mostrados: data.length, libros: data.map(toPublic) });
  },
  {
    name: "list_books",
    description: "Lista libros del catálogo. Filtros opcionales: texto, carrera, facultad o si está en sala.",
    schema: listSchema,
  },
);

export const getBookTool = tool(
  async ({ id }) => {
    console.info(`[⑥ tool] get_book args ${JSON.stringify({ id })}`);
    try {
      const book = await getBook(id);
      return JSON.stringify(toPublic(book));
    } catch (error) {
      if (error instanceof BookError) return error.message;
      throw error;
    }
  },
  {
    name: "get_book",
    description: "Trae un libro por id. El id sale de list_books.",
    schema: z.object({ id: z.string().describe("Id del libro") }),
  },
);

const createBookToolSchema = z.object({
  title: z.string().trim().min(1).max(160).describe("Título"),
  author: z.string().trim().min(1).max(120).describe("Autor"),
  pages: z.number().int().min(1).max(20000).describe("Cantidad de páginas"),
  publishedAt: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Fecha de publicación, AAAA-MM-DD"),
  faculty: z.string().trim().min(1).max(80).describe("Facultad"),
  career: z.string().trim().min(1).max(140).describe("Carrera"),
  copies: z.number().int().min(0).max(99).optional().describe("Cantidad de ejemplares. Si no se indica, es 1"),
});

export const createBookTool = tool(
  async (args, runtime: ToolRuntime<unknown, AgentContext>) => {
    if (!isAdmin(runtime.context)) return "Permiso denegado: solo un administrador puede registrar libros.";
    const parsed = createBookSchema.safeParse(args);
    if (!parsed.success) return "Faltan datos válidos para registrar el libro.";
    console.info(`[⑥ tool] create_book args ${JSON.stringify(parsed.data)}`);
    try {
      const book = await createBook(parsed.data);
      return `Libro registrado: ${book.title}.`;
    } catch (error) {
      if (error instanceof BookError) return error.message;
      throw error;
    }
  },
  {
    name: "create_book",
    description: "Registra un libro. Solo administrador. Pedí título, autor, páginas, fecha, facultad, carrera y ejemplares en total antes de llamarla. Los ejemplares son el stock inicial.",
    schema: createBookToolSchema,
  },
);

export const addCopiesTool = tool(
  async ({ id, cantidad }, runtime: ToolRuntime<unknown, AgentContext>) => {
    if (!isAdmin(runtime.context)) return "Permiso denegado: solo un administrador puede sumar ejemplares.";
    console.info(`[⑥ tool] add_copies args ${JSON.stringify({ id, cantidad })}`);
    try {
      const book = await getBook(id);
      const next = book.copies + cantidad;
      if (next > 99) return `${book.title} tiene ${book.copies} ejemplares. No se puede pasar de 99.`;
      const updated = await updateBook(id, { copies: next });
      const enSala = updated.copies - updated.onLoan;
      return `${updated.title}: ahora hay ${updated.copies} ejemplares y quedan ${enSala} en sala.`;
    } catch (error) {
      if (error instanceof BookError) return error.message;
      throw error;
    }
  },
  {
    name: "add_copies",
    description: "Suma ejemplares a un libro que ya existe. Solo administrador. El id sale de list_books. Si hay más de un título parecido, no la llames: hay que preguntar cuál.",
    schema: z.object({
      id: z.string().describe("Id del libro"),
      cantidad: z.number().int().min(1).max(99).describe("Cuántos ejemplares sumar"),
    }),
  },
);

export const deleteBookTool = tool(
  async ({ id }, runtime: ToolRuntime<unknown, AgentContext>) => {
    if (!isAdmin(runtime.context)) return "Permiso denegado: solo un administrador puede eliminar libros.";
    console.info(`[⑥ tool] delete_book args ${JSON.stringify({ id })}`);
    try {
      const book = await deleteBook(id);
      return `Libro eliminado: ${book.title}.`;
    } catch (error) {
      if (error instanceof BookError) return error.message;
      throw error;
    }
  },
  {
    name: "delete_book",
    description: "Elimina un libro por id. Solo administrador. Primero buscalo con list_books. Si hay más de uno parecido, no borres: preguntá cuál.",
    schema: z.object({ id: z.string().describe("Id del libro a eliminar") }),
  },
);
