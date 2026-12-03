import { isValidObjectId, QueryFilter } from "mongoose";
import Book, { IBookDocument } from "../models/Book.js";
import { escapeRegex } from "../lib/escape-regex.js";
import { isDuplicateKeyError } from "../lib/is-duplicate-key-error.js";
import { countActiveLoans, refreshStock } from "../lib/loan-policy.js";
import { CreateBookInput, ListBooksQuery, UpdateBookInput } from "../schemas/book.schema.js";
import { Paginated } from "../types/pagination.types.js";
import { CoverError, processCover } from "../lib/cover-image.js";
import { deleteObjects, isStorageConfigured, uploadObject } from "../lib/storage.js";

export class BookError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function buildFilter(query: ListBooksQuery): QueryFilter<IBookDocument> {
  const filter: QueryFilter<IBookDocument> = { deletedAt: null };
  if (query.search) {
    const safeSearch = escapeRegex(query.search);
    filter.$or = [
      { title: { $regex: safeSearch, $options: "i" } },
      { author: { $regex: safeSearch, $options: "i" } },
      { career: { $regex: safeSearch, $options: "i" } },
      { faculty: { $regex: safeSearch, $options: "i" } },
    ];
  }
  if (query.faculty) filter.faculty = query.faculty;
  if (query.career) filter.career = query.career;
  if (query.available === "true") filter.available = true;
  if (query.available === "false") filter.available = false;
  return filter;
}

export async function listBooks(query: ListBooksQuery): Promise<Paginated<IBookDocument>> {
  const filter = buildFilter(query);
  const skip = (query.page - 1) * query.limit;
  const direction = query.dir === "desc" ? -1 : 1;
  console.info(`[⑥ service] books.find filtro ${JSON.stringify(filter)} page=${query.page} limit=${query.limit}`);
  const [data, total] =
    query.sort === "left"
      ? await Promise.all([
          Book.aggregate<IBookDocument>([
            { $match: filter },
            { $addFields: { left: { $subtract: [{ $ifNull: ["$copies", 0] }, { $ifNull: ["$onLoan", 0] }] } } },
            { $sort: { left: direction, title: 1 } },
            { $skip: skip },
            { $limit: query.limit },
          ]),
          Book.countDocuments(filter),
        ])
      : await Promise.all([
          Book.find(filter)
            .sort(query.sort && query.sort !== "title" ? { [query.sort]: direction, title: 1 } : { title: direction })
            .skip(skip)
            .limit(query.limit)
            .lean<IBookDocument[]>(),
          Book.countDocuments(filter),
        ]);
  return { data, meta: { total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) } };
}

export async function getBook(id: string) {
  if (!isValidObjectId(id)) throw new BookError(400, "El id no es valido");
  const book = await Book.findOne({ _id: id, deletedAt: null });
  if (!book) throw new BookError(404, "Libro no encontrado");
  return book;
}

export async function createBook(input: CreateBookInput) {
  try {
    const copies = input.copies ?? 1;
    return await Book.create({ ...input, copies, onLoan: 0, available: copies > 0 });
  } catch (error) {
    if (isDuplicateKeyError(error)) throw new BookError(409, "Ya hay un libro con esos datos.");
    throw error;
  }
}

export async function updateBook(id: string, input: UpdateBookInput) {
  if (!isValidObjectId(id)) throw new BookError(400, "El id no es valido");
  const current = await Book.findOne({ _id: id, deletedAt: null });
  if (!current) throw new BookError(404, "Libro no encontrado");
  if (input.copies !== undefined) {
    const onLoan = await countActiveLoans(id);
    if (input.copies < onLoan) {
      throw new BookError(400, `Hay ${onLoan} ejemplares prestados. La cantidad no puede ser menor.`);
    }
  }
  const book = await Book.findByIdAndUpdate(id, input, { new: true, runValidators: true });
  if (!book) throw new BookError(404, "Libro no encontrado");
  await refreshStock(id);
  const fresh = await Book.findById(id);
  if (!fresh) throw new BookError(404, "Libro no encontrado");
  return fresh;
}

export async function deleteBook(id: string, hard = false) {
  if (!isValidObjectId(id)) throw new BookError(400, "El id no es valido");
  const book = await Book.findById(id);
  if (!book || (!hard && book.deletedAt)) throw new BookError(404, "Libro no encontrado");
  const onLoan = await countActiveLoans(id);
  if (onLoan > 0) {
    throw new BookError(409, "Hay ejemplares prestados. No se puede eliminar el título hasta que vuelvan.");
  }
  if (hard) {
    await book.deleteOne();
    await deleteObjects([book.coverUrl, book.coverThumbUrl]);
    return book;
  }
  book.deletedAt = new Date();
  book.available = false;
  await book.save();
  return book;
}

export async function setBookCover(id: string, file: Buffer | undefined) {
  if (!isStorageConfigured()) throw new BookError(503, "La carga de tapas no está configurada en el servidor.");
  if (!file || file.length === 0) throw new BookError(400, "Elegí una imagen para la tapa");
  const book = await getBook(id);
  let cover;
  try {
    cover = await processCover(file);
  } catch (error) {
    if (error instanceof CoverError) throw new BookError(400, error.message);
    throw error;
  }
  const base = `covers/${book._id.toString()}/${cover.hash}`;
  const [coverUrl, coverThumbUrl] = await Promise.all([
    uploadObject(`${base}.webp`, cover.full, "image/webp"),
    uploadObject(`${base}-thumb.webp`, cover.thumb, "image/webp"),
  ]);
  const previous = [book.coverUrl, book.coverThumbUrl].filter((url) => url !== coverUrl && url !== coverThumbUrl);
  book.coverUrl = coverUrl;
  book.coverThumbUrl = coverThumbUrl;
  await book.save();
  await deleteObjects(previous);
  return book;
}

export async function removeBookCover(id: string) {
  const book = await getBook(id);
  const previous = [book.coverUrl, book.coverThumbUrl];
  book.coverUrl = null;
  book.coverThumbUrl = null;
  await book.save();
  await deleteObjects(previous);
  return book;
}
