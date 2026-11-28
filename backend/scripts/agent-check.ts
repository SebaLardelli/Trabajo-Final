import "dotenv/config";
import mongoose from "mongoose";
import { createAgent, FakeToolCallingModel } from "langchain";
import { agentContextSchema } from "../src/agent/context.js";
import { SYSTEM_PROMPT } from "../src/agent/prompts.js";
import { tools } from "../src/agent/tools/index.js";

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("[agent-check] falta MONGODB_URI");
  process.exit(1);
}

const model = new FakeToolCallingModel({
  toolCalls: [[{ name: "list_books", args: { available: true }, id: "list-books" }], []],
});

const agent = createAgent({
  model,
  tools,
  systemPrompt: SYSTEM_PROMPT,
  contextSchema: agentContextSchema,
});

await mongoose.connect(uri);
try {
  const result = await agent.invoke(
    { messages: [{ role: "user", content: "¿Cuántos libros hay en sala?" }] },
    { context: { user: { id: "check", email: "check@biblioteca.test", role: "user" } } },
  );
  const messages = (result as { messages?: { type?: string; content?: unknown }[] }).messages ?? [];
  const tool = [...messages].reverse().find((message) => message.type === "tool");
  const content = typeof tool?.content === "string" ? tool.content : JSON.stringify(tool?.content ?? "");
  if (!content.includes("total")) {
    console.error("[agent-check] list_books no devolvió un total");
    process.exit(1);
  }
  console.info(`[agent-check] OK: list_books devolvió ${content}`);
} finally {
  await mongoose.disconnect();
}
