import { Request, Response } from "express";
import { AgentContext } from "../agent/context.js";
import { streamAgent } from "../agent/agent.js";
import { ChatInput } from "../schemas/agent.schema.js";

export async function chat(req: Request<Record<string, string>, unknown, ChatInput>, res: Response): Promise<void> {
  const user = req.user;
  if (!user) {
    res.status(401).json({ success: false, error: { message: "Sesion requerida" } });
    return;
  }

  console.info(`[① route] POST /api/agent/chat body=${JSON.stringify({ message: req.body.message })}`);
  console.info(`[③ controller] mensaje de ${user.email}: ${JSON.stringify(req.body.message)}`);
  const abort = new AbortController();
  res.on("close", () => abort.abort());

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  console.info("[③ controller] stream SSE abierto (200 text/event-stream)");

  const context: AgentContext = { user: { id: user.id, email: user.email, role: user.role ?? "user" } };

  try {
    for await (const event of streamAgent(req.body.message, context, abort.signal)) {
      if (event.type === "tool") continue;
      res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    }
    res.write("event: done\ndata: {}\n\n");
    console.info("[③ controller] → SSE event: done");
  } catch (error) {
    if (!abort.signal.aborted) {
      console.error("[agent] error:", error);
      res.write(`event: error\ndata: ${JSON.stringify({ message: "El asistente no pudo responder" })}\n\n`);
    }
  } finally {
    res.end();
  }
}
