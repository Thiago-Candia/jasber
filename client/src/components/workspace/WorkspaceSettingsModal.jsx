import { useState } from "react";
import { useSubmit } from "../../hooks/useSubmit";
import { workspaceService } from "../../services";
import { collectErrors, validateImage, validateRequired } from "../../utils/validation";
import FormError from "../FormError";
import ImageField from "../ImageField";
import Modal from "../Modal";
import TextField from "../TextField";

const WorkspaceSettingsModal = ({ workspace, onSaved, onDelete, onClose }) => {
  const [name, setName] = useState(workspace.name);
  const [image, setImage] = useState(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const { submit, pending, error } = useSubmit(workspaceService.update);
  const currentUrl = removeImage ? null : workspace.image_url;

  const handleSelectImage = (file) => {
    const imageError = validateImage(file);
    setFieldErrors((previous) => collectErrors({ ...previous, image: imageError }));
    if (imageError) return;

    setImage(file);
    setRemoveImage(false);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const errors = collectErrors({ name: validateRequired(name, "Ingresá un nombre para el espacio de trabajo.") });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const formData = new FormData();
    formData.append("name", name.trim());
    if (image) formData.append("image", image);
    else if (removeImage) formData.append("image", "");

    const result = await submit(workspace.id, formData);
    if (result.ok) onSaved(result.data);
  };

  return (
    <Modal title="Configurar el espacio de trabajo" onClose={onClose}>
      <form className="form" onSubmit={handleSubmit} noValidate>
        <TextField
          label="Nombre del espacio de trabajo"
          name="name"
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={fieldErrors.name}
          required
        />
        <ImageField
          label="Imagen"
          file={image}
          currentUrl={currentUrl}
          fallbackName={name || workspace.name}
          shape="square"
          onSelect={handleSelectImage}
          onRemove={() => setImage(null)}
          error={fieldErrors.image}
        />
        {!image && currentUrl && (
          <button type="button" className="button button--ghost button--small" onClick={() => setRemoveImage(true)}>
            Quitar la imagen actual
          </button>
        )}
        <FormError error={error} />
        <div className="form__actions">
          <button type="button" className="button button--ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="button button--primary" disabled={pending}>
            {pending ? "Guardando..." : "Guardar cambios"}
          </button>
        </div>
      </form>
      <section className="danger-zone" aria-labelledby="danger-zone-title">
        <h3 id="danger-zone-title" className="danger-zone__title">
          Borrar el espacio de trabajo
        </h3>
        <p className="muted">Se borran sus canales, mensajes y adjuntos. No se puede deshacer.</p>
        <button type="button" className="button button--danger button--small" onClick={onDelete}>
          Borrar espacio de trabajo
        </button>
      </section>
    </Modal>
  );
};

export default WorkspaceSettingsModal;
