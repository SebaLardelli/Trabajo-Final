import { createAgent } from "langchain";
import { formatToolAnswer } from "./answer.js";
import { AgentContext, agentContextSchema } from "./context.js";
import { llm } from "./llm.js";
import { SYSTEM_PROMPT } from "./prompts.js";
import { tools } from "./tools/index.js";

export type AgentEvent = { type: "token"; text: string } | { type: "tool"; name: string; args: unknown };

const agent = createAgent({
  model: llm,
  tools,
  systemPrompt: SYSTEM_PROMPT,
  contextSchema: agentContextSchema,
});

export async function* streamAgent(
  message: string,
  context: AgentContext,
  signal: AbortSignal,
): AsyncGenerator<AgentEvent> {
  console.info(`[④ agent] arranca el loop con: ${JSON.stringify(message)}`);
  let turns = 0;
  const stream = await agent.stream(
    { messages: [{ role: "user", content: message }] },
    { streamMode: ["messages", "updates"], recursionLimit: 10, signal, context },
  );

  let answer = "";
  let ordered = "";
  for await (const part of stream) {
    const [mode, payload] = part as [string, unknown];
    if (mode === "messages") {
      const [chunk] = payload as [{ type?: string; text?: string }];
      if (chunk?.type === "ai" && chunk.text) answer += chunk.text;
      continue;
    }
    const updates = payload as Record<string, { messages?: { type?: string; name?: string; content?: unknown; tool_calls?: { name: string; args: unknown }[] }[] }>;
    for (const update of Object.values(updates)) {
      for (const msg of update?.messages ?? []) {
        for (const call of msg.tool_calls ?? []) {
          turns += 1;
          answer = "";
          console.info(`[④ agent] vuelta ${turns}: el LLM pide la tool "${call.name}" con args ${JSON.stringify(call.args)}`);
          yield { type: "tool", name: call.name, args: call.args };
        }
        const content = typeof msg.content === "string"
          ? msg.content
          : Array.isArray(msg.content)
            ? msg.content.map((part) => (typeof part === "string" ? part : part && typeof part === "object" && "text" in part ? String(part.text ?? "") : "")).join("")
            : "";
        if (msg.type === "tool" && msg.name && content) {
          ordered = formatToolAnswer(msg.name, content) ?? ordered;
        }
      }
    }
  }
  const visible = (ordered || answer)
    .replace(/```[\s\S]*?```/g, "")
    .replace(/\b(?:list_books|get_book|list_loans|create_book|add_copies|delete_book)\s*\([\s\S]*?\)/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (visible) yield { type: "token", text: visible };
  console.info(`[④ agent] fin del loop en ${turns} tools`);
}
