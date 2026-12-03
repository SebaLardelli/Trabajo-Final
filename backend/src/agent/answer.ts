type BookRow = {
  titulo?: string;
  autor?: string;
  carrera?: string;
  hojas?: number;
  paginas?: number;
  disponibles?: number;
  ejemplares?: number;
  prestados?: number;
};

type LoanRow = {
  libro?: string;
  estado?: string;
  desde?: string;
  hasta?: string;
  devuelto?: string;
  alumno?: string;
};

const ESTADOS: Record<string, string> = {
  active: "activo",
  overdue: "vencido",
  returned: "devuelto",
};

function fecha(value: string | undefined): string {
  if (!value) return "";
  const match = value.match(/(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

function booksOf(payload: unknown): { total: number; books: BookRow[] } | null {
  if (!payload || typeof payload !== "object") return null;
  const row = payload as BookRow & { total?: number; libros?: BookRow[] };
  if (Array.isArray(row.libros)) return { total: row.total ?? row.libros.length, books: row.libros };
  if (row.titulo) return { total: 1, books: [row] };
  return null;
}

export function formatToolAnswer(name: string, content: string): string | null {
  let payload: unknown;
  try {
    payload = JSON.parse(content);
  } catch {
    return null;
  }
  if (name === "list_books" || name === "get_book") return formatBooks(payload);
  if (name === "list_loans") return formatLoans(payload);
  return null;
}

function formatBooks(payload: unknown): string | null {
  const parsed = booksOf(payload);
  if (!parsed) return null;
  if (parsed.books.length === 0) return "No hay libros con esos datos.";
  const intro = parsed.total === 1 ? "Encontré 1 libro." : `Encontré ${parsed.total} libros.`;
  const note = parsed.books.length < parsed.total ? ` Te muestro los primeros ${parsed.books.length}.` : "";
  const blocks = parsed.books.map((book) => {
    const hojas = book.hojas ?? book.paginas ?? 0;
    const total = book.ejemplares ?? 0;
    const disponibles = book.disponibles ?? Math.max(0, total - (book.prestados ?? 0));
    return [
      `**${book.titulo ?? "Libro"}**`,
      `- Autor: ${book.autor ?? "Sin autor"}`,
      `- Páginas: ${hojas}`,
      `- Disponibles para alquilar: ${disponibles}`,
      book.carrera ? `- Carrera: ${book.carrera}` : "",
    ].filter(Boolean).join("\n");
  });
  return [`${intro}${note}`, ...blocks].join("\n\n");
}

function formatLoans(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || !("prestamos" in payload)) return null;
  const row = payload as { total?: number; prestamos?: LoanRow[] };
  const loans = row.prestamos ?? [];
  if (loans.length === 0) return "No hay préstamos.";
  const total = row.total ?? loans.length;
  const intro = total === 1 ? "Encontré 1 préstamo." : `Encontré ${total} préstamos.`;
  const note = loans.length < total ? ` Te muestro los primeros ${loans.length}.` : "";
  const blocks = loans.map((loan) => {
    const lines = [`**${loan.libro ?? "Libro"}**`];
    if (loan.alumno) lines.push(`- Alumno: ${loan.alumno}`);
    if (loan.estado) lines.push(`- Estado: ${ESTADOS[loan.estado] ?? loan.estado}`);
    const desde = fecha(loan.desde);
    const hasta = fecha(loan.hasta);
    const devuelto = fecha(loan.devuelto);
    if (desde) lines.push(`- Desde: ${desde}`);
    if (hasta) lines.push(`- Hasta: ${hasta}`);
    if (devuelto) lines.push(`- Devuelto: ${devuelto}`);
    return lines.join("\n");
  });
  return [`${intro}${note}`, ...blocks].join("\n\n");
}
