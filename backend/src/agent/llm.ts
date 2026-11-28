import { ChatGroq } from "@langchain/groq";

const MODEL = process.env.GROQ_MODEL ?? "openai/gpt-oss-20b";

export const llm = new ChatGroq({ model: MODEL, temperature: 0, streaming: true });

console.info(`[⑤ llm] Groq listo: model=${MODEL} streaming=true`);
