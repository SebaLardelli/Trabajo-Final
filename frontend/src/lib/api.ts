import axios from "axios";

// Ruta relativa: mismo origen que el front. En local la resuelve el proxy de Vite;
// en Render, el rewrite /api/* del Static Site.
export const api = axios.create({
  baseURL: "/api",
});

function messageFrom(data: unknown): string | null {
  if (!data || typeof data !== "object" || !("error" in data)) return null;
  const error = data.error;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message;
  return null;
}

export const getErrorMessage = (err: unknown): string => {
  if (typeof err === "string") return err;
  if (axios.isAxiosError(err)) return messageFrom(err.response?.data) ?? err.message;
  if (err && typeof err === "object" && "data" in err) {
    const parsed = messageFrom(err.data);
    if (parsed) return parsed;
  }
  if (err instanceof Error && err.message) return err.message;
  return "Error desconocido";
};
