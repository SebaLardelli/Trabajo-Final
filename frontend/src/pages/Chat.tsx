import { useState, type FormEvent } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useSession } from "../lib/auth-client";
import { readSSE } from "../lib/sse";

type ToolCall = { name: string; args: unknown };
type ChatMessage = { role: "user" | "assistant"; text: string; tools: ToolCall[] };

const QUESTIONS = [
  "¿Cuántos libros de Sistemas hay en sala?",
  "¿Qué libros de Francis D. K. Ching hay?",
  "¿Cuáles son mis préstamos?",
];

const ADMIN_ACTIONS = [
  "Sumá 2 ejemplares de Saber ver la arquitectura.",
  "Registrá el libro Arte de proyectar, de Ernst Neufert, 568 páginas, publicado el 2012-01-01, facultad Arquitectura, carrera Arquitectura.",
  "Eliminá el libro [título]. Si hay más de uno, no borres: preguntame cuál.",
];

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
  const [pick, setPick] = useState("");

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || pending) return;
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
        body: JSON.stringify({ message: text }),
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
          Acciones
          <select
            className="field font-normal"
            value={pick}
            onChange={(event) => {
              setDraft(event.target.value);
              setPick("");
            }}
          >
            <option value="">Elegí una pregunta</option>
            <optgroup label="Consultas">
              {QUESTIONS.map((prompt) => (
                <option key={prompt} value={prompt}>
                  {prompt}
                </option>
              ))}
            </optgroup>
            {isAdmin && (
              <optgroup label="Solo administrador">
                {ADMIN_ACTIONS.map((prompt) => (
                  <option key={prompt} value={prompt}>
                    {prompt}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        <p className="mt-2 text-sm text-muted">La frase queda en el campo. No cambia roles, no borra alumnos y no recuerda el mensaje anterior.</p>
      </header>
      <div className="flex flex-1 flex-col gap-3">
        {messages.map((message, index) => (
          <article key={index} className={message.role === "user" ? "self-end max-w-[85%] rounded-2xl bg-accent px-4 py-3 text-on-accent" : "max-w-full rounded-2xl border border-line bg-card px-4 py-3 text-ink"}>
            {message.role === "assistant" && message.tools.length > 0 && (
              <p className="mb-2 text-xs text-muted">
                {message.tools.map((tool) => `${tool.name}(${JSON.stringify(tool.args ?? {})})`).join(" · ")}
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
