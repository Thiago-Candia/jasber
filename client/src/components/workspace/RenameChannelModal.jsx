import { useState } from "react";
import { useSubmit } from "../../hooks/useSubmit";
import { channelService } from "../../services";
import { normalizeChannelName } from "../../utils/channels";
import FormError from "../FormError";
import Modal from "../Modal";
import TextField from "../TextField";

const RenameChannelModal = ({ channel, onRenamed, onClose }) => {
  const [name, setName] = useState(channel.name);
  const [nameError, setNameError] = useState(null);
  const { submit, pending, error } = useSubmit(channelService.rename);
  const normalized = normalizeChannelName(name);

  const handleSubmit = async (event) => {
    event.preventDefault();

    const validationError = normalized ? null : "Ingresá un nombre para el canal.";
    setNameError(validationError);
    if (validationError) return;

    const result = await submit(channel.id, normalized);
    if (result.ok) onRenamed(result.data);
  };

  return (
    <Modal title={`Renombrar #${channel.name}`} onClose={onClose}>
      <form className="form" onSubmit={handleSubmit} noValidate>
        <TextField
          label="Nuevo nombre del canal"
          name="name"
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
          hint={normalized ? `Va a quedar como #${normalized}` : null}
          error={nameError}
          required
        />
        <FormError error={error} />
        <div className="form__actions">
          <button type="button" className="button button--ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="button button--primary" disabled={pending}>
            {pending ? "Guardando..." : "Renombrar"}
          </button>
        </div>
      </form>
    </Modal>
  );
};

export default RenameChannelModal;
