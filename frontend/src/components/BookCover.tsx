import { useState } from "react";
import { spineColor } from "../lib/spine";

interface BookCoverProps {
  title: string;
  src?: string | null;
  // Medidas reales de la imagen: el navegador reserva el lugar y la página no salta al cargar.
  width: number;
  height: number;
  className: string;
  fallback: string;
  fallbackClassName: string;
  // true solo para la tapa grande del detalle, que se ve apenas abre la página.
  priority?: boolean;
}

// Muestra la tapa si hay una; si no hay o no carga, el lomo de color con iniciales.
export const BookCover = ({ title, src, width, height, className, fallback, fallbackClassName, priority = false }: BookCoverProps) => {
  const [failed, setFailed] = useState<string | null>(null);
  if (src && failed !== src) {
    return (
      <img
        src={src}
        alt={`Tapa de ${title}`}
        width={width}
        height={height}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={priority ? "high" : "auto"}
        onError={() => setFailed(src)}
        className={`${className} bg-line object-cover`}
      />
    );
  }
  return (
    <span className={fallbackClassName} style={{ background: spineColor(title) }} aria-hidden>
      {fallback}
    </span>
  );
};
