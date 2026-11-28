import { z } from "zod";

export const chatSchema = z.object({
  message: z.string().trim().min(1, { error: "Escribí una pregunta" }).max(1000),
});

export type ChatInput = z.infer<typeof chatSchema>;
