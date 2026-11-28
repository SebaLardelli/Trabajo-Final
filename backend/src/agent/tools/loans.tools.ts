import { tool, type ToolRuntime } from "langchain";
import { z } from "zod";
import { listLoans } from "../../services/loans.service.js";
import { AgentContext, isAdmin } from "../context.js";

export const listLoansTool = tool(
  async (args, runtime: ToolRuntime<unknown, AgentContext>) => {
    const admin = isAdmin(runtime.context);
    const userId = admin ? undefined : runtime.context?.user.id;
    if (!admin && !userId) return "No se pudo identificar al alumno.";
    const status = args.status ?? undefined;
    console.info(`[⑥ tool] list_loans args ${JSON.stringify({ status, propio: !admin })}`);
    const { data, meta } = await listLoans({ status, userId, page: 1, limit: 20 });
    const loans = data.map((loan) => ({
      libro: loan.title,
      estado: loan.status,
      desde: loan.startDate,
      hasta: loan.dueDate,
      devuelto: loan.returnedAt ? loan.returnedAt.slice(0, 10) : "",
      ...(admin ? { alumno: loan.userName, correo: loan.userEmail, carrera: loan.userCareer } : {}),
    }));
    return JSON.stringify({ total: meta.total, mostrados: loans.length, prestamos: loans });
  },
  {
    name: "list_loans",
    description: "Lista préstamos. Un alumno solo ve los suyos. El administrador ve todos. Filtro opcional: active, overdue o returned.",
    schema: z.object({
      status: z.enum(["active", "overdue", "returned"]).nullish().describe("Estado del préstamo"),
    }),
  },
);
