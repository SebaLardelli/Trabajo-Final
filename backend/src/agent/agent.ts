import { createAgent } from "langchain";
import { formatToolAnswer } from "./answer.js";
import { AgentContext, agentContextSchema } from "./context.js";
import { llm } from "./llm.js";
import { SYSTEM_PROMPT } from "./prompts.js";
import { tools } from "./tools/index.js";

export type AgentEvent = { type: "token"; text: string } | { type: "tool"; name: string; args: unknown };

function readContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((part) => (typeof part === "string" ? part : part && typeof part === "object" && "text" in part ? String(part.text ?? "") : "")).join("");
}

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
  let toolName = "";
  let toolContent = "";
  const absorbTool = (name: string | undefined, content: string) => {
    if (!name || !content) return;
    if (name !== toolName) {
      toolName = name;
      toolContent = content;
    } else if (content.startsWith(toolContent) || toolContent.startsWith(content)) {
      toolContent = content.length >= toolContent.length ? content : toolContent;
    } else {
      toolContent += content;
    }
    ordered = formatToolAnswer(toolName, toolContent) ?? ordered;
  };
  for await (const part of stream) {
    const [mode, payload] = part as [string, unknown];
    if (mode === "messages") {
      const [chunk] = payload as [{ type?: string; text?: string; name?: string; content?: unknown }];
      if (chunk?.type === "tool") absorbTool(chunk.name, readContent(chunk.content));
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
        if (msg.type === "tool") absorbTool(msg.name, readContent(msg.content));
      }
    }
  }
  const visible = (ordered || answer)
    .replace(/```[\s\S]*?```/g, "")
    .replace(/\b(?:list_books|get_book|list_loans|create_book|add_copies|delete_book|update_student)\s*\([\s\S]*?\)/g, "")
    .replace(/[    ]/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (visible) yield { type: "token", text: visible };
  console.info(`[④ agent] fin del loop en ${turns} tools`);
}
