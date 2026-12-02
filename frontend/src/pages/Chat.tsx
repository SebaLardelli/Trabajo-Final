import { useState, type FormEvent } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { authClient, useSession } from "../lib/auth-client";
import { CAREERS, FACULTIES } from "../data/uai";
import { getErrorMessage } from "../lib/api";
import { readSSE } from "../lib/sse";
import { spineColor } from "../lib/spine";
import { useLazyListBooksQuery } from "../store/booksApi";

type ChatMessage = { role: "user" | "assistant"; text: string };

function forTheReader(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, "")
    .replace(/\b(?:list_books|get_book|list_loans|create_book|add_copies|delete_book|update_student)\s*\([\s\S]*?\)/g, "")
    .replace(/[‐‑–—]/g, "-")
    .replace(/(\d{4})-(\d{2})-(\d{2})/g, (_, year, month, day) => `${day}/${month}/${year}`)
    .replace(/([^\n\d])(\d+)\.\s*/g, "$1\n$2. ")
    .replace(/([a-záéíóúüñ])([A-ZÁÉÍÓÚÜÑ])/g, "$1\n$2")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

type AnswerItem = { title: string; lines: string[] };

function detailsFrom(rest: string): string[] {
  const lines: string[] = [];
  const estado = rest.match(/\b(activo|vencido|devuelto|en sala)\b/i);
  const desde = rest.match(/desde el (\d{2}\/\d{2}\/\d{4})/i);
  const hasta = rest.match(/hasta el (\d{2}\/\d{2}\/\d{4})/i);
  const devuelto = rest.match(/devuelto el (\d{2}\/\d{2}\/\d{4})/i);
  const ejemplares = rest.match(/(\d+)\s+ejemplares?/i);
  const enSala = rest.match(/(\d+)\s+en sala/i);
  const autor = rest.match(/\bde ([A-ZÁÉÍÓÚÑ][^,.]*)/);
  if (estado) lines.push(`Estado: ${estado[1].toLowerCase()}`);
  if (desde) lines.push(`Desde: ${desde[1]}`);
  if (hasta) lines.push(`Hasta: ${hasta[1]}`);
  if (devuelto && !desde) lines.push(`Devuelto: ${devuelto[1]}`);
  if (autor) lines.push(`Autor: ${autor[1].trim()}`);
  if (ejemplares) lines.push(`Ejemplares: ${ejemplares[1]}`);
  if (enSala) lines.push(`En sala: ${enSala[1]}`);
  if (lines.length === 0 && rest.trim()) {
    const name = rest.replace(/\.$/, "").trim();
    lines.push(/\d/.test(name) ? name : `Autor: ${name}`);
  }
  return lines;
}

function asItem(line: string): AnswerItem | null {
  const cleaned = line.replace(/^[-*]\s+/, "").replace(/^\d+\.\s+/, "").replace(/\*\*/g, "").trim();
  const parts = cleaned.split(/\s+-\s+/);
  if (parts.length < 2) return null;
  const title = parts[0].replace(/\.$/, "").trim();
  if (title.length < 2) return null;
  const lines = detailsFrom(parts.slice(1).join(" - "));
  if (lines.length === 0) return null;
  return { title, lines };
}

function fromTable(raw: string): { intro: string; items: AnswerItem[] } | null {
  if (!raw.includes("|")) return null;
  const cells = raw.split("|").map((cell) => cell.trim()).filter((cell) => cell && !/^[-:]+$/.test(cell));
  const headerAt = cells.findIndex((cell) => /^(libro|páginas|paginas|disponibles|autor)/i.test(cell));
  if (headerAt < 0) return null;
  const headers: string[] = [];
  let index = headerAt;
  while (index < cells.length && /^(libro|páginas|paginas|disponibles|autor|carrera)/i.test(cells[index])) {
    headers.push(cells[index].toLowerCase());
    index += 1;
  }
  const width = Math.max(headers.length, 1);
  const items: AnswerItem[] = [];
  while (index < cells.length) {
    const row = cells.slice(index, index + width);
    index += width;
    const title = row[0]?.replace(/\*\*/g, "").trim();
    if (!title) continue;
    const lines: string[] = [];
    headers.forEach((header, column) => {
      if (column === 0 || header === "libro") return;
      const value = row[column];
      if (!value) return;
      if (header.startsWith("página") || header.startsWith("pagina")) lines.push(`Páginas: ${value}`);
      else if (header.startsWith("disponible")) lines.push(`Disponibles para alquilar: ${value}`);
      else if (header.startsWith("autor")) lines.push(`Autor: ${value}`);
      else lines.push(`${header[0].toUpperCase()}${header.slice(1)}: ${value}`);
    });
    items.push({ title, lines });
  }
  if (items.length === 0) return null;
  const who = cells.slice(0, headerAt).join(" ").trim();
  const intro = who ? (/[.?!]/.test(who) ? who : `Libros de ${who}`) : "";
  return { intro, items };
}

function structureAnswer(raw: string): { intro: string; note: string; items: AnswerItem[] } {
  const table = fromTable(raw);
  if (table) return { intro: table.intro, note: "", items: table.items };
  const text = forTheReader(raw);
  const rows = text
    .split(/\n/)
    .flatMap((line) => line.split(/\.\s+(?=[A-ZÁÉÍÓÚÑ])/))
    .map((line) => line.trim())
    .filter(Boolean);
  const items: AnswerItem[] = [];
  const intro: string[] = [];
  const note: string[] = [];
  let current: AnswerItem | null = null;

  const close = () => {
    if (current) items.push(current);
    current = null;
  };

  for (const row of rows) {
    if (/^\*\*[^*]+\*\*$/.test(row) || /^#{1,3}\s+\S/.test(row)) {
      close();
      current = { title: row.replace(/\*\*/g, "").replace(/^#{1,3}\s+/, ""), lines: [] };
      continue;
    }
    if (/^[-*]\s+/.test(row) && current) {
      current.lines.push(row.replace(/^[-*]\s+/, "").replace(/\*\*/g, ""));
      continue;
    }
    const item = asItem(row);
    if (item) {
      close();
      items.push(item);
      continue;
    }
    if (!current && items.length === 0) intro.push(row.replace(/\*\*/g, ""));
    else if (current) current.lines.push(row.replace(/^[-*]\s+/, "").replace(/\*\*/g, ""));
    else note.push(row.replace(/\*\*/g, ""));
  }
  close();
  return {
    intro: intro.join(" ").replace(/\s+/g, " ").trim(),
    note: note.join(" ").replace(/\s+/g, " ").trim(),
    items,
  };
}

function coverInitials(title: string): string {
  const parts = title.split(/\s+/).filter((word) => word.length > 2);
  const source = parts.length > 0 ? parts : title.split(/\s+/);
  return source.slice(0, 2).map((word) => word[0]?.toUpperCase() ?? "").join("");
}

function AssistantAnswer({ text, pending }: { text: string; pending: boolean }) {
  if (!text) return <p>{pending ? "…" : ""}</p>;
  const view = structureAnswer(text);
  if (view.items.length === 0) {
    return (
      <div className="[&_p+p]:mt-3 [&_strong]:font-semibold">
        <Markdown remarkPlugins={[remarkGfm]}>{forTheReader(text)}</Markdown>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {view.intro && <p>{view.intro}</p>}
      {view.items.map((item, index) => (
        <div key={`${item.title}-${index}`} className="rounded-xl border border-line bg-paper px-3 py-3">
          <div className="flex gap-3">
            {item.lines.some((line) => line.startsWith("Páginas:") || line.startsWith("Hojas:") || line.startsWith("Autor:")) && (
              <span
                className="grid h-16 w-11 shrink-0 place-items-center rounded-lg text-xs font-semibold text-white"
                style={{ background: spineColor(item.title) }}
                aria-hidden
              >
                {coverInitials(item.title)}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{item.title}</p>
              {item.lines.length > 0 && (
                <dl className="mt-2 flex flex-col gap-1.5">
                  {item.lines.map((line) => {
                    const split = line.indexOf(":");
                    const label = split > 0 ? line.slice(0, split) : "";
                    const value = split > 0 ? line.slice(split + 1).trim() : line;
                    return (
                      <div key={line}>
                        {label && <dt className="text-xs text-muted">{label}</dt>}
                        <dd>{value}</dd>
                      </div>
                    );
                  })}
                </dl>
              )}
            </div>
          </div>
        </div>
      ))}
      {view.note && <p>{view.note}</p>}
    </div>
  );
}

type Action = "" | "sala" | "autor" | "prestamos" | "sumar" | "eliminar" | "registrar" | "alumno";
type CareerAsk = "" | "cuales" | "cuantos" | "alquilar" | "autores" | "otra";
type StudentRow = { email: string; name: string; career: string };
type StockBook = { id: string; title: string; copies: number };

export const Chat = () => {
  const { data: session } = useSession();
  const isAdmin = session?.user.role === "admin";
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [abort, setAbort] = useState<AbortController | null>(null);
  const [action, setAction] = useState<Action>("");
  const [books, setBooks] = useState<StockBook[] | null>(null);
  const [bookId, setBookId] = useState("");
  const [amount, setAmount] = useState(1);
  const [career, setCareer] = useState("");
  const [careerAsk, setCareerAsk] = useState<CareerAsk>("");
  const [author, setAuthor] = useState("");
  const [authors, setAuthors] = useState<string[] | null>(null);
  const [title, setTitle] = useState("");
  const [pages, setPages] = useState("");
  const [copies, setCopies] = useState(1);
  const [publishedAt, setPublishedAt] = useState("");
  const [faculty, setFaculty] = useState("");
  const [students, setStudents] = useState<StudentRow[] | null>(null);
  const [studentEmail, setStudentEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newCareer, setNewCareer] = useState("");
  const [stockNote, setStockNote] = useState("");
  const [stockBusy, setStockBusy] = useState(false);
  const [loadCatalog] = useLazyListBooksQuery();

  const needsBook = action === "sumar" || action === "eliminar";
  const book = books?.find((item) => item.id === bookId);
  const student = students?.find((item) => item.email === studentEmail);

  function studentQuestion(person = student, name = newName, nextCareer = newCareer): string {
    if (!person || !name.trim() || !nextCareer) return "";
    return `Cambiá los datos del alumno ${person.name}. El nombre pasa a ser ${name.trim()}. La carrera pasa a ser ${nextCareer}.`;
  }

  async function loadBooks() {
    if (books || stockBusy) return;
    setStockBusy(true);
    setStockNote("");
    try {
      const result = await loadCatalog({ page: 1, limit: 200, sort: "title", dir: "asc" }).unwrap();
      setBooks(result.data.map((item) => ({ id: item._id, title: item.title, copies: item.copies ?? 0 })));
    } catch (caught) {
      setStockNote(getErrorMessage(caught));
    } finally {
      setStockBusy(false);
    }
  }

  function careerQuestion(name: string, ask: CareerAsk): string {
    if (!name || !ask) return "";
    if (ask === "cuales") return `¿Cuáles son los libros de ${name}? Listá cada uno con autor, páginas y cuántos hay disponibles para alquilar.`;
    if (ask === "cuantos") return `¿Cuántos libros de ${name} hay?`;
    if (ask === "alquilar") return `¿Qué libros de ${name} se pueden alquilar? De cada uno mostrá autor, páginas y disponibles.`;
    if (ask === "autores") return `¿Qué autores hay en los libros de ${name}?`;
    return `Carrera: ${name}. `;
  }

  function questionFor(next: Action, chosen = book, added = amount): string {
    if (next === "prestamos") return isAdmin ? "¿Qué préstamos tienen los alumnos?" : "¿Cuáles son mis préstamos?";
    if (next === "sala") return careerQuestion(career, careerAsk);
    if (next === "autor" && author.trim()) return `¿Qué libros de ${author.trim()} hay?`;
    if (next === "sumar" && chosen && added >= 1) return `Sumá ${added} ejemplares del libro "${chosen.title}".`;
    if (next === "eliminar" && chosen) return `Eliminá el libro "${chosen.title}". Si no es ese, no borres.`;
    if (next === "alumno") return studentQuestion();
    if (next === "registrar" && title.trim() && author.trim() && pages && publishedAt && faculty && career && copies >= 0 && copies <= 99) {
      return `Registrá el libro ${title.trim()}, de ${author.trim()}, ${pages} páginas, publicado el ${publishedAt}, facultad ${faculty}, carrera ${career}, con ${copies} ejemplares en total.`;
    }
    return "";
  }

  function chooseAction(next: Action) {
    setAction(next);
    setDraft(questionFor(next));
    if (next === "sumar" || next === "eliminar") void loadBooks();
    if (next === "autor") void loadAuthors();
    if (next === "alumno") void loadStudents();
  }

  async function loadAuthors() {
    if (authors || stockBusy) return;
    setStockBusy(true);
    setStockNote("");
    try {
      const result = await loadCatalog({ page: 1, limit: 500, sort: "author", dir: "asc" }).unwrap();
      const names = [...new Set(result.data.map((item) => item.author.trim()).filter(Boolean))];
      names.sort((a, b) => a.localeCompare(b, "es"));
      setAuthors(names);
    } catch (caught) {
      setStockNote(getErrorMessage(caught));
    } finally {
      setStockBusy(false);
    }
  }

  async function loadStudents() {
    if (students || stockBusy) return;
    setStockBusy(true);
    setStockNote("");
    try {
      const { data, error: listError } = await authClient.admin.listUsers({ query: { limit: 100 } });
      if (listError) throw new Error(listError.message ?? "No se pudieron listar los alumnos");
      setStudents(
        (data?.users ?? [])
          .filter((user) => Boolean(user.email) && user.email !== "admin@biblioteca.test")
          .map((user) => ({
            email: user.email ?? "",
            name: user.name,
            career: "career" in user && typeof user.career === "string" ? user.career : "",
          })),
      );
    } catch (caught) {
      setStockNote(getErrorMessage(caught));
    } finally {
      setStockBusy(false);
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || pending) return;
    const hidden = (action === "sumar" || action === "eliminar") && book
      ? `id=${book.id}`
      : action === "alumno" && student
        ? `email=${student.email}`
        : "";
    const reference = hidden ? `${text}\n\nReferencia interna, no la menciones ni la copies: ${hidden}` : text;
    setDraft("");
    setError("");
    setMessages((prev) => [...prev, { role: "user", text }, { role: "assistant", text: "" }]);
    const controller = new AbortController();
    setAbort(controller);
    setPending(true);

    const updateAssistant = (change: (message: ChatMessage) => ChatMessage) => {
      setMessages((prev) => prev.map((message, index) => (index === prev.length - 1 ? change(message) : message)));
    };

    try {
      const response = await fetch("/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: reference }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? "No se pudo consultar al asistente");
      }
      await readSSE(response, ({ event: kind, data }) => {
        if (kind === "token") {
          updateAssistant((message) => ({ ...message, text: forTheReader(message.text + String(data.text ?? "")) }));
        }
        if (kind === "error") setError(String(data.message ?? "El asistente no pudo responder"));
      });
    } catch (caught) {
      if (!(caught instanceof DOMException && caught.name === "AbortError")) {
        setError(caught instanceof Error ? caught.message : "El asistente no pudo responder");
      }
    } finally {
      setPending(false);
      setAbort(null);
    }
  }

  return (
    <section className="mx-auto flex min-h-[70vh] w-full max-w-3xl flex-col gap-4 px-4 py-8">
      <header>
        <h1 className="text-2xl font-semibold text-ink">Asistente</h1>
        <p className="mt-1 text-sm text-muted">Preguntá por el catálogo y por los préstamos. Cada pregunta es independiente.</p>
        <label className="mt-4 flex flex-col gap-1.5 text-sm font-medium">
          Acción
          <select className="field font-normal" value={action} onChange={(event) => chooseAction(event.target.value as Action)}>
            <option value="">Elegí una acción</option>
            <option value="sala">Mencionar una carrera</option>
            <option value="autor">Libros de un autor</option>
            <option value="prestamos">{isAdmin ? "Préstamos de los alumnos" : "Mis préstamos"}</option>
            {isAdmin && <option value="sumar">Sumar ejemplares</option>}
            {isAdmin && <option value="eliminar">Eliminar un libro</option>}
            {isAdmin && <option value="registrar">Registrar un libro</option>}
            {isAdmin && <option value="alumno">Cambiar datos de un alumno</option>}
          </select>
        </label>
        {action === "sala" && (
          <div className="mt-2 flex flex-col gap-2">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Carrera
              <select className="field font-normal" value={career} onChange={(event) => { const name = event.target.value; setCareer(name); setDraft(careerQuestion(name, careerAsk)); }}>
                <option value="">Elegí la carrera</option>
                {CAREERS.map((item) => (
                  <option key={item.name} value={item.name}>{item.name}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Tipo de pregunta
              <select className="field font-normal" value={careerAsk} onChange={(event) => { const ask = event.target.value as CareerAsk; setCareerAsk(ask); setDraft(careerQuestion(career, ask)); }}>
                <option value="">Elegí el tipo de pregunta</option>
                <option value="cuales">Cuáles son los libros</option>
                <option value="alquilar">Cuáles se pueden alquilar</option>
                <option value="autores">Qué autores hay</option>
                <option value="cuantos">Cuántos libros hay</option>
                <option value="otra">Otra pregunta</option>
              </select>
            </label>
          </div>
        )}
        {action === "autor" && (
          <label className="mt-2 flex flex-col gap-1.5 text-sm font-medium">
            Autor
            <select className="field font-normal" value={author} onChange={(event) => { const name = event.target.value; setAuthor(name); setDraft(name ? `¿Qué libros de ${name} hay? Listá cada uno con páginas y cuántos hay disponibles para alquilar.` : ""); }}>
              <option value="">{stockBusy && !authors ? "Cargando autores…" : "Elegí un autor"}</option>
              {authors?.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </label>
        )}
        {needsBook && (
          <label className="mt-2 flex flex-col gap-1.5 text-sm font-medium">
            Libro
            <select className="field font-normal" value={bookId} onChange={(event) => {
              const id = event.target.value;
              setBookId(id);
              const chosen = books?.find((item) => item.id === id);
              setDraft(questionFor(action, chosen));
            }}>
              <option value="">{stockBusy && !books ? "Cargando títulos…" : "Elegí un libro"}</option>
              {books?.map((item) => (
                <option key={item.id} value={item.id}>{item.title} · {item.copies}</option>
              ))}
            </select>
          </label>
        )}
        {action === "sumar" && (
          <label className="mt-2 flex flex-col gap-1.5 text-sm font-medium">
            Cantidad
            <input type="number" min={1} max={99} className="field font-normal" value={amount} aria-label="Ejemplares a sumar" onChange={(event) => {
              const next = Number(event.target.value);
              setAmount(next);
              setDraft(questionFor("sumar", book, next));
            }} />
          </label>
        )}
        {action === "alumno" && (
          <div className="mt-2 flex flex-col gap-2">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Alumno
              <select className="field font-normal" value={studentEmail} onChange={(event) => {
                const email = event.target.value;
                const found = students?.find((item) => item.email === email);
                setStudentEmail(email);
                setNewName(found?.name ?? "");
                setNewCareer(found?.career ?? "");
                setDraft(studentQuestion(found, found?.name ?? "", found?.career ?? ""));
              }}>
                <option value="">{stockBusy && !students ? "Cargando alumnos…" : "Elegí un alumno"}</option>
                {students?.map((item) => (
                  <option key={item.email} value={item.email}>{item.name} · {item.career || "Sin carrera"}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Nombre
              <input className="field font-normal" value={newName} onChange={(event) => { setNewName(event.target.value); setDraft(studentQuestion(student, event.target.value, newCareer)); }} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Carrera
              <select className="field font-normal" value={newCareer} onChange={(event) => { setNewCareer(event.target.value); setDraft(studentQuestion(student, newName, event.target.value)); }}>
                <option value="">Elegí la carrera</option>
                {CAREERS.map((item) => (
                  <option key={item.name} value={item.name}>{item.name}</option>
                ))}
              </select>
            </label>
          </div>
        )}
        {action === "registrar" && (
          <div className="mt-2 flex flex-col gap-2">
            <input className="field font-normal" value={title} placeholder="Título" onChange={(event) => setTitle(event.target.value)} />
            <input className="field font-normal" value={author} placeholder="Autor" onChange={(event) => setAuthor(event.target.value)} />
            <input className="field font-normal" type="number" min={1} value={pages} placeholder="Páginas" onChange={(event) => setPages(event.target.value)} />
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Ejemplares totales
              <input className="field font-normal" type="number" min={0} max={99} value={copies} onChange={(event) => setCopies(Number(event.target.value))} />
            </label>
            <input className="field font-normal" type="date" value={publishedAt} aria-label="Fecha de publicación" onChange={(event) => setPublishedAt(event.target.value)} />
            <select className="field font-normal" value={faculty} onChange={(event) => { setFaculty(event.target.value); setCareer(""); }} aria-label="Facultad">
              <option value="">Elegí la facultad</option>
              {FACULTIES.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <select className="field font-normal" value={career} onChange={(event) => setCareer(event.target.value)} aria-label="Carrera">
              <option value="">Elegí la carrera</option>
              {CAREERS.filter((item) => item.faculty === faculty).map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
            </select>
            <button type="button" className="btn-ghost text-sm" onClick={() => setDraft(questionFor("registrar"))}>Armar la pregunta</button>
          </div>
        )}
        {stockNote && <p className="mt-2 text-sm text-muted">{stockNote}</p>}
        <p className="mt-2 text-sm text-muted">La acción y los atributos arman la pregunta. Revisala y enviá. No cambia roles, no borra alumnos y no recuerda el mensaje anterior.</p>
      </header>
      <div className="flex flex-1 flex-col gap-3">
        {messages.map((message, index) => (
          <article key={index} className={message.role === "user" ? "self-end max-w-[85%] rounded-2xl bg-accent px-4 py-3 text-on-accent" : "max-w-full rounded-2xl border border-line bg-card px-4 py-3 text-ink"}>
            {message.role === "assistant" ? (
              <div className="overflow-x-auto text-sm">
                <AssistantAnswer text={message.text} pending={pending && index === messages.length - 1} />
              </div>
            ) : (
              <p className="text-sm">{message.text}</p>
            )}
          </article>
        ))}
        {error && <p className="text-sm text-stamp">{error}</p>}
      </div>
      <form onSubmit={send} className="flex gap-2">
        <input value={draft} onChange={(event) => setDraft(event.target.value)} className="field flex-1" placeholder={action === "sala" ? "Escribí qué querés saber de esa carrera" : "Escribí tu pregunta"} maxLength={1000} />
        {pending ? (
          <button type="button" className="btn-ghost" onClick={() => abort?.abort()}>
            Cancelar
          </button>
        ) : (
          <button type="submit" className="btn">
            Enviar
          </button>
        )}
      </form>
    </section>
  );
};
