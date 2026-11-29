import { tool, type ToolRuntime } from "langchain";
import mongoose from "mongoose";
import { z } from "zod";
import { findCareer } from "../../data/uai.js";
import { AgentContext, isAdmin } from "../context.js";

const FIXED_ADMIN_EMAIL = "admin@biblioteca.test";

export const updateStudentTool = tool(
  async ({ email, nombre, carrera }, runtime: ToolRuntime<unknown, AgentContext>) => {
    if (!isAdmin(runtime.context)) return "Permiso denegado: solo un administrador puede cambiar datos de un alumno.";
    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail === FIXED_ADMIN_EMAIL) return "La cuenta de administrador fija no se modifica.";
    const db = mongoose.connection.db;
    if (!db) return "No se pudo acceder a los alumnos.";
    const user = await db.collection("user").findOne({ email: { $regex: `^${cleanEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } });
    if (!user) return "No encontramos a ese alumno.";
    const set: Record<string, string> = {};
    if (nombre?.trim()) set.name = nombre.trim();
    if (carrera?.trim()) {
      const found = findCareer(carrera);
      if (!found) return "Esa carrera no está en la UAI.";
      set.career = found.name;
      set.faculty = found.faculty;
    }
    if (Object.keys(set).length === 0) return "No hay datos para cambiar.";
    await db.collection("user").updateOne({ _id: user._id }, { $set: set });
    const name = set.name ?? (typeof user.name === "string" ? user.name : "El alumno");
    const careerName = set.career ?? (typeof user.career === "string" ? user.career : "sin carrera");
    return `${name} quedó actualizado. Carrera: ${careerName}.`;
  },
  {
    name: "update_student",
    description: "Cambia el nombre y la carrera de un alumno. Solo administrador. No borra alumnos ni modifica la cuenta fija. El email sale de la referencia interna.",
    schema: z.object({
      email: z.string().trim().min(3).max(160).describe("Correo del alumno"),
      nombre: z.string().trim().min(1).max(80).nullish().describe("Nuevo nombre, si hay que cambiarlo"),
      carrera: z.string().trim().min(1).max(140).nullish().describe("Nueva carrera de la UAI, si hay que cambiarla"),
    }),
  },
);
