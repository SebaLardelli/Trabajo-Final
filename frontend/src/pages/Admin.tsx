import { useEffect, useMemo, useState } from "react";
import { BookForm, type CoverChange } from "../components/BookForm";
import { ConfirmModal } from "../components/ConfirmModal";
import { catalogAuthors, filterDemoBooks } from "../data/catalog";
import { CAREERS } from "../data/uai";
import { getErrorMessage } from "../lib/api";
import { formatPublished } from "../lib/days";
import type { BookFormValues } from "../schemas/book.schema";
import { bookStock } from "../lib/stock";
import {
  useCreateBookMutation,
  useDeleteBookMutation,
  useListBooksQuery,
  useRemoveCoverMutation,
  useUpdateBookMutation,
  useUploadCoverMutation,
} from "../store/booksApi";
import { useLoanSummaryQuery } from "../store/loansApi";
import type { Book } from "../types/book";

type SortKey = "title" | "author" | "career" | "pages" | "publishedAt" | "copies" | "left" | "onLoan";

const PAGE = 10;

const columns: { key: SortKey; label: string; align?: "right" }[] = [
  { key: "title", label: "Título" },
  { key: "author", label: "Autor" },
  { key: "career", label: "Carrera" },
  { key: "pages", label: "Páginas", align: "right" },
  { key: "publishedAt", label: "Publicación" },
  { key: "copies", label: "Totales", align: "right" },
  { key: "left", label: "Quedan", align: "right" },
  { key: "onLoan", label: "Prestados", align: "right" },
];

function sortValue(book: Book, key: SortKey): string | number {
  const stock = bookStock(book);
  if (key === "pages") return book.pages;
  if (key === "copies") return stock.total;
  if (key === "left") return stock.left;
  if (key === "onLoan") return stock.loaned;
  if (key === "publishedAt") return new Date(book.publishedAt).getTime() || 0;
  return (book[key] ?? "").toLocaleLowerCase("es");
}

export const Admin = () => {
  const [editing, setEditing] = useState<Book | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [career, setCareer] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("title");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const [useDemo, setUseDemo] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{ book: Book; hard: boolean } | null>(null);
  const [createBook] = useCreateBookMutation();
  const [updateBook] = useUpdateBookMutation();
  const [uploadCover] = useUploadCoverMutation();
  const [removeCover] = useRemoveCoverMutation();
  const [deleteBook, deleteState] = useDeleteBookMutation();

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setSearch(query.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(handle);
  }, [query]);

  const listed = useListBooksQuery({
    page,
    limit: PAGE,
    search: search || undefined,
    career: career || undefined,
    sort: sortKey,
    dir: sortDir,
  });
  const summaryQuery = useLoanSummaryQuery(undefined, { skip: useDemo });

  useEffect(() => {
    if (listed.isError) setError(getErrorMessage(listed.error));
  }, [listed.isError, listed.error]);

  useEffect(() => {
    if (!listed.isSuccess || search || career) return;
    setUseDemo(listed.data.meta.total === 0);
  }, [listed.isSuccess, listed.data, search, career]);

  const demoPage = useMemo(() => {
    if (!useDemo) return null;
    const all = filterDemoBooks({ page: 1, limit: 500, search, career });
    const direction = sortDir === "asc" ? 1 : -1;
    const sorted = [...all.data].sort((a, b) => {
      const left = sortValue(a, sortKey);
      const right = sortValue(b, sortKey);
      if (typeof left === "number" && typeof right === "number") return (left - right) * direction;
      return String(left).localeCompare(String(right), "es") * direction;
    });
    const start = (page - 1) * PAGE;
    return {
      books: sorted.slice(start, start + PAGE),
      total: all.meta.total,
      totalPages: Math.max(1, Math.ceil(all.meta.total / PAGE)),
    };
  }, [useDemo, search, career, sortKey, sortDir, page]);

  const books = useDemo ? (demoPage?.books ?? []) : (listed.data?.data ?? []);
  const total = useDemo ? (demoPage?.total ?? 0) : (listed.data?.meta.total ?? 0);
  const totalPages = useDemo ? (demoPage?.totalPages ?? 1) : Math.max(1, listed.data?.meta.totalPages ?? 1);
  const loading = !useDemo && (listed.isLoading || listed.isFetching);
  const fromPage = useDemo;
  const summary = useDemo ? null : (summaryQuery.data ?? null);

  const careers = useMemo(
    () => [...CAREERS.map((item) => item.name), "Todas las carreras"].sort((a, b) => a.localeCompare(b, "es")),
    [],
  );
  const authors = useMemo(
    () => [...new Set([...catalogAuthors(), ...books.map((book) => book.author)])].sort((a, b) => a.localeCompare(b, "es")),
    [books],
  );

  const sortBy = (key: SortKey) => {
    setPage(1);
    if (sortKey === key) {
      setSortDir((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(key);
    setSortDir("asc");
  };

  const handleSave = async (values: BookFormValues, cover: CoverChange) => {
    if (editing?._id.startsWith("demo-")) {
      setError("Estos libros son los que se ven en el inicio. Se pueden editar cuando quedan guardados en la base.");
      return;
    }
    const saved = editing ? await updateBook({ id: editing._id, values }).unwrap() : await createBook(values).unwrap();
    try {
      if (cover.file) await uploadCover({ id: saved._id, file: cover.file }).unwrap();
      else if (cover.remove) await removeCover(saved._id).unwrap();
    } catch (err) {
      // El libro ya quedó guardado: el formulario pasa a editarlo para reintentar solo la tapa.
      setEditing(saved);
      throw new Error(`El libro se guardó, pero la tapa no: ${getErrorMessage(err)}`);
    }
    setEditing(null);
    setFormOpen(false);
  };

  const askDelete = (book: Book) => {
    if (book._id.startsWith("demo-")) {
      setError("Estos libros son los que se ven en el inicio. Se pueden eliminar cuando quedan guardados en la base.");
      return;
    }
    setError(null);
    setPendingDelete({ book, hard: false });
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    try {
      await deleteBook({ id: pendingDelete.book._id, hard: pendingDelete.hard }).unwrap();
      if (editing?._id === pendingDelete.book._id) {
        setEditing(null);
        setFormOpen(false);
      }
      setPendingDelete(null);
    } catch (err) {
      setError(getErrorMessage(err));
      setPendingDelete(null);
    }
  };

  const stats = summary
    ? [
        ["Títulos", summary.titles],
        ["Totales", summary.copies],
        ["Quedan", summary.inRoom],
        ["Prestados", summary.onLoan],
      ]
    : [["Títulos", books.length]];

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Libros</h1>
          <p className="mt-2 text-sm text-muted">
            {fromPage ? "Este listado es el mismo catálogo que se ve en el inicio." : "Tocá un encabezado para ordenar la tabla."}
          </p>
        </div>
        <button
          type="button"
          className="btn text-sm"
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
            setError(null);
          }}
        >
          Nuevo libro
        </button>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(([label, value]) => (
          <div key={String(label)} className="panel px-4 py-3">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="text-2xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      {formOpen && (
        <div className="mt-6 max-w-xl">
          <BookForm
            book={editing}
            authors={authors}
            onSave={handleSave}
            onCancel={() => {
              setEditing(null);
              setFormOpen(false);
            }}
          />
        </div>
      )}

      {error && <p className="mt-4 alert">{error}</p>}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm font-medium">
          Buscar
          <input className="field font-normal" value={query} placeholder="Título, autor o carrera" onChange={(event) => setQuery(event.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium sm:w-72">
          Carrera
          <select
            className="field font-normal"
            value={career}
            onChange={(event) => {
              setCareer(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Todas</option>
            {careers.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
      </div>

      <p className="mt-3 text-sm text-muted">
        {total === 0 ? "0 libros" : `${(page - 1) * PAGE + (books.length ? 1 : 0)}–${(page - 1) * PAGE + books.length} de ${total}`}
      </p>

      <div className="panel mt-3 max-h-[70vh] overflow-auto">
        <table className="w-full min-w-[1100px] text-left text-sm">
          <thead className="sticky top-0 z-10 bg-card text-muted">
            <tr className="border-b border-line">
              {columns.map((column) => {
                const active = sortKey === column.key;
                return (
                  <th key={column.key} className="px-3 py-3 font-medium" aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : "none"}>
                    <button
                      type="button"
                      className={`flex w-full items-center gap-1 hover:text-ink ${column.align === "right" ? "justify-end" : ""} ${active ? "text-ink" : ""}`}
                      onClick={() => sortBy(column.key)}
                    >
                      {column.label}
                      <span aria-hidden className="text-xs">
                        {active ? (sortDir === "asc" ? "↑" : "↓") : "↕"}
                      </span>
                    </button>
                  </th>
                );
              })}
              <th className="px-3 py-3 font-medium">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {books.map((book) => {
              const stock = bookStock(book);
              return (
              <tr key={book._id} className={`border-b border-line last:border-0 ${editing?._id === book._id ? "bg-field" : ""}`}>
                <td className="px-3 py-3 font-medium">{book.title}</td>
                <td className="px-3 py-3">{book.author}</td>
                <td className="px-3 py-3">{book.career ?? "—"}</td>
                <td className="px-3 py-3 text-right tabular-nums">{book.pages}</td>
                <td className="px-3 py-3">{formatPublished(book.publishedAt)}</td>
                <td className="px-3 py-3 text-right tabular-nums">{stock.total}</td>
                <td className={`px-3 py-3 text-right tabular-nums ${stock.left === 0 ? "text-amber-700 dark:text-amber-200" : ""}`}>
                  {stock.left === 0 ? "Sin ejemplares" : stock.left}
                </td>
                <td className="px-3 py-3 text-right tabular-nums">{stock.loaned}</td>
                <td className="px-3 py-3">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="btn-ghost text-sm"
                      onClick={() => {
                        setEditing(book);
                        setFormOpen(true);
                        setError(null);
                      }}
                    >
                      Editar
                    </button>
                    <button type="button" className="btn-ghost text-sm text-danger" onClick={() => askDelete(book)}>
                      Eliminar
                    </button>
                  </div>
                </td>
              </tr>
              );
            })}
            {books.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-6 text-muted">
                  {loading ? "Cargando la lista…" : "No hay libros con ese filtro."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex items-center justify-center gap-3">
        <button type="button" className="btn-ghost" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>
          Anterior
        </button>
        <span className="text-sm text-muted">
          Página {page} de {totalPages}
        </span>
        <button type="button" className="btn-ghost" disabled={page >= totalPages || loading} onClick={() => setPage((current) => current + 1)}>
          Siguiente
        </button>
      </div>
      <ConfirmModal
        open={pendingDelete !== null}
        title="Eliminar libro"
        message={pendingDelete ? `¿Eliminar ${pendingDelete.book.title}?` : ""}
        confirmLabel="Confirmar"
        pending={deleteState.isLoading}
        hard={pendingDelete?.hard ?? false}
        onHardChange={(hard) => setPendingDelete((current) => (current ? { ...current, hard } : current))}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void confirmDelete()}
      />
    </section>
  );
};
