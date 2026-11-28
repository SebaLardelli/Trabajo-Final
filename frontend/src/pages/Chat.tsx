import { useState, type FormEvent } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useSession } from "../lib/auth-client";
import { CAREERS, FACULTIES } from "../data/uai";
import { getErrorMessage } from "../lib/api";
import { readSSE } from "../lib/sse";
import { listBooks } from "../services/books";

type ToolCall = { name: string; args: unknown };
type ChatMessage = { role: "user" | "assistant"; text: string; tools: ToolCall[] };

type Action = "" | "sala" | "autor" | "prestamos" | "sumar" | "eliminar" | "registrar";
type StockBook = { id: string; title: string; copies: number };

const TOOL_LABELS: Record<string, string> = {
  list_books: "Buscando en el catálogo…",
  get_book: "Abriendo el libro…",
  list_loans: "Revisando los préstamos…",
  create_book: "Registrando el libro…",
  add_copies: "Sumando ejemplares…",
  delete_book: "Eliminando el libro…",
};

export const Chat = () => {
  const { data: session } = useSession();
  const isAdmin = session?.user.role === "admin";
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [abort, setAbort] = useState<AbortController | null>(null);
  const [action, setAction] = useState<Action>("");
  const [books, setBooks] = useState<StockBook[] | null>(null);
  const [bookId, setBookId] = useState("");
  const [amount, setAmount] = useState(1);
  const [career, setCareer] = useState("");
  const [author, setAuthor] = useState("");
  const [title, setTitle] = useState("");
  const [pages, setPages] = useState("");
  const [copies, setCopies] = useState(1);
  const [publishedAt, setPublishedAt] = useState("");
  const [faculty, setFaculty] = useState("");
  const [stockNote, setStockNote] = useState("");
  const [stockBusy, setStockBusy] = useState(false);

  const needsBook = action === "sumar" || action === "eliminar";
  const book = books?.find((item) => item.id === bookId);

  async function loadBooks() {
    if (books || stockBusy) return;
    setStockBusy(true);
    setStockNote("");
    try {
      const result = await listBooks({ page: 1, limit: 200, sort: "title", dir: "asc" });
      setBooks(result.data.map((item) => ({ id: item._id, title: item.title, copies: item.copies ?? 0 })));
    } catch (caught) {
      setStockNote(getErrorMessage(caught));
    } finally {
      setStockBusy(false);
    }
  }

  function questionFor(next: Action, chosen = book, added = amount): string {
    if (next === "prestamos") return isAdmin ? "¿Qué préstamos tienen los alumnos?" : "¿Cuáles son mis préstamos?";
    if (next === "sala" && career) return `¿Cuántos libros de ${career} hay en sala?`;
    if (next === "autor" && author.trim()) return `¿Qué libros de ${author.trim()} hay?`;
    if (next === "sumar" && chosen && added >= 1) return `Sumá ${added} ejemplares del libro "${chosen.title}".`;
    if (next === "eliminar" && chosen) return `Eliminá el libro "${chosen.title}". Si no es ese, no borres.`;
    if (next === "registrar" && title.trim() && author.trim() && pages && publishedAt && faculty && career && copies >= 0 && copies <= 99) {
      return `Registrá el libro ${title.trim()}, de ${author.trim()}, ${pages} páginas, publicado el ${publishedAt}, facultad ${faculty}, carrera ${career}, con ${copies} ejemplares en total.`;
    }
    return "";
  }

  function chooseAction(next: Action) {
    setAction(next);
    setDraft(questionFor(next));
    if (next === "sumar" || next === "eliminar") void loadBooks();
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || pending) return;
    const reference = (action === "sumar" || action === "eliminar") && book
      ? `${text}\n\nReferencia interna, no la menciones ni la copies: id=${book.id}`
      : text;
    setDraft("");
    setError("");
    setStatus("");
    setMessages((prev) => [...prev, { role: "user", text, tools: [] }, { role: "assistant", text: "", tools: [] }]);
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
        if (kind === "tool") {
          const name = String(data.name ?? "");
          setStatus(TOOL_LABELS[name] ?? "Consultando…");
          updateAssistant((message) => ({ ...message, tools: [...message.tools, { name, args: data.args }] }));
        }
        if (kind === "token") {
          updateAssistant((message) => ({ ...message, text: message.text + String(data.text ?? "") }));
        }
        if (kind === "error") setError(String(data.message ?? "El asistente no pudo responder"));
      });
    } catch (caught) {
      if (!(caught instanceof DOMException && caught.name === "AbortError")) {
        setError(caught instanceof Error ? caught.message : "El asistente no pudo responder");
      }
    } finally {
      setPending(false);
      setStatus("");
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
            <option value="sala">Libros en sala de una carrera</option>
            <option value="autor">Libros de un autor</option>
            <option value="prestamos">{isAdmin ? "Préstamos de los alumnos" : "Mis préstamos"}</option>
            {isAdmin && <option value="sumar">Sumar ejemplares</option>}
            {isAdmin && <option value="eliminar">Eliminar un libro</option>}
            {isAdmin && <option value="registrar">Registrar un libro</option>}
          </select>
        </label>
        {action === "sala" && (
          <label className="mt-2 flex flex-col gap-1.5 text-sm font-medium">
            Carrera
            <select className="field font-normal" value={career} onChange={(event) => { setCareer(event.target.value); setDraft(event.target.value ? `¿Cuántos libros de ${event.target.value} hay en sala?` : ""); }}>
              <option value="">Elegí la carrera</option>
              {CAREERS.map((item) => (
                <option key={item.name} value={item.name}>{item.name}</option>
              ))}
            </select>
          </label>
        )}
        {action === "autor" && (
          <label className="mt-2 flex flex-col gap-1.5 text-sm font-medium">
            Autor
            <input className="field font-normal" value={author} onChange={(event) => { setAuthor(event.target.value); setDraft(event.target.value.trim() ? `¿Qué libros de ${event.target.value.trim()} hay?` : ""); }} placeholder="Elegí el autor" />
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
            {message.role === "assistant" && message.tools.length > 0 && (
              <p className="mb-2 text-xs text-muted">
                {message.tools.map((tool) => {
                  const args = tool.args && typeof tool.args === "object"
                    ? Object.fromEntries(Object.entries(tool.args as Record<string, unknown>).filter(([key]) => key !== "id"))
                    : {};
                  const shown = JSON.stringify(args);
                  return shown === "{}" ? tool.name : `${tool.name}(${shown})`;
                }).join(" · ")}
              </p>
            )}
            {message.role === "assistant" ? (
              <div className="overflow-x-auto text-sm [&_ol]:list-decimal [&_ol]:pl-5 [&_p+p]:mt-2 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-5">
                <Markdown remarkPlugins={[remarkGfm]}>{message.text || (pending ? "…" : "")}</Markdown>
              </div>
            ) : (
              <p className="text-sm">{message.text}</p>
            )}
          </article>
        ))}
        {status && <p className="text-sm text-muted">{status}</p>}
        {error && <p className="text-sm text-stamp">{error}</p>}
      </div>
      <form onSubmit={send} className="flex gap-2">
        <input value={draft} onChange={(event) => setDraft(event.target.value)} className="field flex-1" placeholder="Escribí tu pregunta" maxLength={1000} />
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
