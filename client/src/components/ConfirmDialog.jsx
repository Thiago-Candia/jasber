import { useState } from "react";
import { useSubmit } from "../hooks/useSubmit";
import FormError from "./FormError";
import Modal from "./Modal";
import TextField from "./TextField";

const ConfirmDialog = ({
  title,
  children,
  confirmLabel,
  pendingLabel = "Procesando...",
  requiredText = null,
  onConfirm,
  onDone,
  onClose
}) => {
  const [typed, setTyped] = useState("");
  const { submit, pending, error } = useSubmit(onConfirm);
  const matches = !requiredText || typed.trim() === requiredText;

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!matches) return;

    const result = await submit();
    if (result.ok) onDone?.(result.data);
  };

  return (
    <Modal title={title} onClose={onClose}>
      <form className="form" onSubmit={handleSubmit} noValidate>
        <div className="confirm__text">{children}</div>
        {requiredText && (
          <TextField
            label={`Escribí "${requiredText}" para confirmar`}
            name="confirmation"
            autoComplete="off"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        )}
        <FormError error={error} />
        <div className="form__actions">
          <button type="button" className="button button--ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="button button--danger" disabled={!matches || pending}>
            {pending ? pendingLabel : confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
};

export default ConfirmDialog;
