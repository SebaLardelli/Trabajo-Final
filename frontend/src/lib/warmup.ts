import { useEffect, useState } from "react";

// En el plan gratuito de Render la API se duerme sin visitas y tarda cerca de un minuto en volver.
// Login y Registro la despiertan apenas se abren, así el clic en GitHub o Google no espera ese arranque.
export type BackendState = "checking" | "waking" | "ready";

let ready = false;

// Si el usuario vuelve con "Atrás" desde GitHub o Google, el navegador restaura la página
// desde su caché con el botón en "Conectando…". Esto lo destraba.
export function useResetOnPageRestore(reset: () => void): void {
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) reset();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [reset]);
}

export function useBackendWarmup(): BackendState {
  const [state, setState] = useState<BackendState>(ready ? "ready" : "checking");

  useEffect(() => {
    if (ready) return;
    let active = true;
    const slow = window.setTimeout(() => {
      if (active && !ready) setState("waking");
    }, 2500);
    const ping = async () => {
      for (let attempt = 0; attempt < 20 && active; attempt += 1) {
        try {
          const response = await fetch("/api/auth/ok", { cache: "no-store" });
          if (response.ok) {
            ready = true;
            if (active) setState("ready");
            return;
          }
        } catch {
          // Render responde 502/503 o corta la conexión mientras arranca: se reintenta.
        }
        await new Promise((resolve) => window.setTimeout(resolve, 3000));
      }
    };
    void ping();
    return () => {
      active = false;
      window.clearTimeout(slow);
    };
  }, []);

  return state;
}
