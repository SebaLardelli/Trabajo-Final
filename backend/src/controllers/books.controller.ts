import { Request, Response } from "express";
import { CreateBookInput, ListBooksQuery, LoanBookInput, UpdateBookInput } from "../schemas/book.schema.js";
import {
  BookError,
  createBook as saveBook,
  deleteBook as removeBook,
  getBook,
  listBooks as findBooks,
  removeBookCover,
  setBookCover,
  updateBook as saveBookChanges,
} from "../services/books.service.js";
import { LoanError, Reader, borrowBook, returnOwnCopy } from "../lib/loan-policy.js";

function sendBookError(res: Response, error: unknown, fallback: string): void {
  if (error instanceof BookError) {
    res.status(error.status).json({ success: false, error: { message: error.message } });
    return;
  }
  console.error(fallback, error);
  res.status(500).json({ success: false, error: { message: fallback } });
}

function readId(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export async function listBooks(_req: Request, res: Response): Promise<void> {
  try {
    const page = await findBooks(res.locals.query as ListBooksQuery);
    res.status(200).json(page);
  } catch (error) {
    sendBookError(res, error, "No se pudieron obtener los libros");
  }
}

export async function getBookById(req: Request, res: Response): Promise<void> {
  try {
    const book = await getBook(readId(req.params.id));
    res.status(200).json(book);
  } catch (error) {
    sendBookError(res, error, "No se pudo obtener el libro");
  }
}

export async function createBook(req: Request<Record<string, string>, unknown, CreateBookInput>, res: Response): Promise<void> {
  const user = req.user;
  if (!user) {
    res.status(401).json({ success: false, error: { message: "Sesion requerida" } });
    return;
  }
  if (user.role !== "admin") {
    res.status(403).json({ success: false, error: { message: "Solo un administrador puede registrar libros." } });
    return;
  }
  try {
    const book = await saveBook(req.body);
    res.status(201).json(book);
  } catch (error) {
    sendBookError(res, error, "No se pudo crear el libro");
  }
}

export async function updateBook(req: Request<{ id: string }, unknown, UpdateBookInput>, res: Response): Promise<void> {
  try {
    const book = await saveBookChanges(readId(req.params.id), req.body);
    res.status(200).json(book);
  } catch (error) {
    sendBookError(res, error, "No se pudo actualizar el libro");
  }
}

export async function loanBook(req: Request<{ id: string }, unknown, LoanBookInput>, res: Response): Promise<void> {
  const id = readId(req.params.id);
  try {
    await getBook(id);
    const user = req.user;
    if (!user?.id || !user.email) {
      res.status(401).json({ success: false, error: { message: "Sesion requerida" } });
      return;
    }
    const reader: Reader = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      career: user.career,
    };
    if (req.body.available) await returnOwnCopy(reader, id);
    else await borrowBook({ bookId: id, reader, actorIsAdmin: user.role === "admin", forSelf: true });
    res.status(200).json(await getBook(id));
  } catch (error) {
    if (error instanceof LoanError) {
      res.status(error.status).json({ success: false, error: { message: error.message } });
      return;
    }
    sendBookError(res, error, "No se pudo registrar el prestamo");
  }
}

function wantsHardDelete(req: Request): boolean {
  const value = req.query.hard;
  if (Array.isArray(value)) return value[0] === "true";
  return value === "true";
}

export async function deleteBook(req: Request, res: Response): Promise<void> {
  try {
    await removeBook(readId(req.params.id), wantsHardDelete(req));
    res.status(204).send();
  } catch (error) {
    sendBookError(res, error, "No se pudo eliminar el libro");
  }
}

export async function uploadBookCover(req: Request, res: Response): Promise<void> {
  try {
    const book = await setBookCover(readId(req.params.id), req.file?.buffer);
    res.status(200).json(book);
  } catch (error) {
    sendBookError(res, error, "No se pudo guardar la tapa");
  }
}

export async function deleteBookCover(req: Request, res: Response): Promise<void> {
  try {
    const book = await removeBookCover(readId(req.params.id));
    res.status(200).json(book);
  } catch (error) {
    sendBookError(res, error, "No se pudo quitar la tapa");
  }
}
