interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  pending?: boolean;
  hard?: boolean;
  onHardChange?: (hard: boolean) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmModal = ({
  open,
  title,
  message,
  confirmLabel = "Confirmar",
  pending = false,
  hard = false,
  onHardChange,
  onCancel,
  onConfirm,
}: ConfirmModalProps) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4" role="presentation" onClick={onCancel}>
      <div
        className="panel w-full max-w-md p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="confirm-title" className="text-xl font-semibold">
          {title}
        </h2>
        <p className="mt-2 text-sm text-muted">{message}</p>
        {onHardChange && (
          <label className="mt-4 flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={hard}
              onChange={(event) => onHardChange(event.target.checked)}
            />
            <span>Eliminar de la base (baja física). Sin esta marca queda la baja lógica y el registro deja de verse.</span>
          </label>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn-ghost text-sm" disabled={pending} onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className="btn text-sm" disabled={pending} onClick={onConfirm}>
            {pending ? "Guardando…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
