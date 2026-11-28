import { z } from "zod";

export const agentContextSchema = z.object({
  user: z.object({
    id: z.string(),
    email: z.string(),
    role: z.string(),
  }),
});

export type AgentContext = z.infer<typeof agentContextSchema>;

export function isAdmin(context: AgentContext | undefined): boolean {
  return context?.user.role === "admin";
}
