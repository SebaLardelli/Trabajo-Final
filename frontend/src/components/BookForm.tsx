import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { AuthorField } from "./AuthorField";
import { CAREERS } from "../data/uai";
import { getErrorMessage } from "../lib/api";
import { COVER_ACCEPT, CoverFileError, compressCover } from "../lib/image";
import { bookSchema, emptyBook, toBookFormValues, type BookFormValues } from "../schemas/book.schema";
import type { Book } from "../types/book";

export interface CoverChange {
  file: File | null;
  remove: boolean;
}

interface BookFormProps {
  book: Book | null;
  authors: string[];
  onSave: (values: BookFormValues, cover: CoverChange) => Promise<void>;
  onCancel: () => void;
}

function kb(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function facultyOf(career: string): string {
  if (career === "Todas las carreras") return "Formación general";
  return CAREERS.find((item) => item.name === career)?.faculty ?? "";
}

const careerNames = ["Todas las carreras", ...CAREERS.map((item) => item.name)].sort((a, b) => a.localeCompare(b, "es"));

export const BookForm = ({ book, authors, onSave, onCancel }: BookFormProps) => {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<BookFormValues>({
    resolver: zodResolver(bookSchema),
    values: book ? toBookFormValues(book) : emptyBook,
  });
  const career = watch("career");
  const author = watch("author");
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [removeCover, setRemoveCover] = useState(false);
  const [coverNote, setCoverNote] = useState<string | null>(null);
  const [coverError, setCoverError] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setValue("faculty", facultyOf(career));
  }, [career, setValue]);

  // Al cambiar de libro se descarta la tapa elegida para el anterior.
  useEffect(() => {
    setCoverFile(null);
    setRemoveCover(false);
    setCoverNote(null);
    setCoverError(null);
    if (fileInput.current) fileInput.current.value = "";
  }, [book?._id]);

  useEffect(() => {
    if (!coverFile) {
      setCoverPreview(null);
      return;
    }
    const url = URL.createObjectURL(coverFile);
    setCoverPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [coverFile]);

  const chooseCover = async (file: File | undefined) => {
    setCoverError(null);
    setCoverNote(null);
    if (!file) return;
    setCompressing(true);
    try {
      const compressed = await compressCover(file);
      setCoverFile(compressed);
      setRemoveCover(false);
      setCoverNote(compressed.size < file.size ? `Comprimida de ${kb(file.size)} a ${kb(compressed.size)}` : `${kb(compressed.size)}`);
    } catch (err) {
      setCoverFile(null);
      setCoverError(err instanceof CoverFileError ? err.message : "No se pudo preparar la imagen");
      if (fileInput.current) fileInput.current.value = "";
    } finally {
      setCompressing(false);
    }
  };

  const clearCover = () => {
    setCoverFile(null);
    setCoverNote(null);
    setCoverError(null);
    setRemoveCover(Boolean(book?.coverUrl));
    if (fileInput.current) fileInput.current.value = "";
  };

  const onSubmit = async (values: BookFormValues) => {
    try {
      await onSave({ ...values, faculty: facultyOf(values.career), available: values.copies > 0 }, { file: coverFile, remove: removeCover });
      reset(emptyBook);
      setCoverFile(null);
      setRemoveCover(false);
      setCoverNote(null);
      if (fileInput.current) fileInput.current.value = "";
    } catch (err) {
      setError("root.server", { message: getErrorMessage(err) });
    }
  };

  const shownCover = coverPreview ?? (removeCover ? null : (book?.coverThumbUrl ?? book?.coverUrl ?? null));

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)} className="panel flex flex-col gap-4 p-5">
      <h2 className="text-xl font-semibold">{book ? `Editar ${book.title}` : "Nuevo libro"}</h2>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Título
        <input className="field font-normal" {...register("title")} />
        {errors.title && <span className="field-error">{errors.title.message}</span>}
      </label>
      <AuthorField
        key={book?._id ?? "nuevo"}
        value={author}
        authors={authors}
        error={errors.author?.message}
        onChange={(next) => setValue("author", next, { shouldValidate: true })}
      />
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Carrera
        <select className="field font-normal" {...register("career")}>
          <option value="">Elegí una carrera</option>
          {careerNames.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        {errors.career && <span className="field-error">{errors.career.message}</span>}
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Páginas
          <input type="number" min={1} className="field font-normal" {...register("pages", { valueAsNumber: true })} />
          {errors.pages && <span className="field-error">{errors.pages.message}</span>}
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Publicación
          <input type="date" className="field font-normal" {...register("publishedAt")} />
          {errors.publishedAt && <span className="field-error">{errors.publishedAt.message}</span>}
        </label>
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Ejemplares totales
        <input type="number" min={0} max={99} className="field font-normal" {...register("copies", { valueAsNumber: true })} />
        {errors.copies && <span className="field-error">{errors.copies.message}</span>}
      </label>
      <div className="flex flex-col gap-1.5 text-sm font-medium">
        <span>Tapa (opcional)</span>
        <div className="flex items-start gap-3">
          {shownCover ? (
            <img src={shownCover} alt="Vista previa de la tapa" width={160} height={240} className="h-24 w-16 shrink-0 rounded-lg bg-line object-cover" />
          ) : (
            <span className="grid h-24 w-16 shrink-0 place-items-center rounded-lg border border-dashed border-line text-xs font-normal text-muted">Sin tapa</span>
          )}
          <div className="flex min-w-0 flex-col gap-2">
            <input
              ref={fileInput}
              type="file"
              accept={COVER_ACCEPT}
              aria-label="Elegir tapa"
              disabled={compressing || isSubmitting}
              onChange={(event) => void chooseCover(event.target.files?.[0])}
              className="text-sm font-normal file:mr-3 file:rounded-full file:border-0 file:bg-field file:px-3 file:py-1.5 file:text-sm file:font-medium"
            />
            <span className="text-xs font-normal text-muted">
              {compressing ? "Comprimiendo…" : (coverNote ?? "JPG, PNG, WebP o AVIF, hasta 5 MB. Se guarda en WebP y recortada a 2:3.")}
            </span>
            {shownCover && (
              <button type="button" onClick={clearCover} className="self-start text-xs font-medium text-danger">
                Quitar tapa
              </button>
            )}
            {coverError && <span className="field-error">{coverError}</span>}
          </div>
        </div>
      </div>
      {errors.root?.server && (
        <p role="alert" className="alert">
          {errors.root.server.message}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={isSubmitting || compressing} className="btn">
          {isSubmitting ? "Guardando..." : book ? "Guardar cambios" : "Crear"}
        </button>
        <button type="button" onClick={onCancel} className="btn-ghost">
          Cancelar
        </button>
      </div>
    </form>
  );
};
