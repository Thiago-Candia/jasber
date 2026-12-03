import { useState } from "react";
import { toast } from "sonner";
import { useResource } from "../../hooks/useResource";
import { useSubmit } from "../../hooks/useSubmit";
import { membershipService } from "../../services";
import { validateEmail } from "../../utils/validation";
import Avatar from "../Avatar";
import FormError from "../FormError";
import Modal from "../Modal";
import { ErrorState, LoadingState } from "../StatusView";
import TextField from "../TextField";

const ROLE_LABELS = { owner: "Dueño", admin: "Admin", member: "Miembro" };

const toUser = ({ id, name, email, avatar_url }) => ({ id, name, email, avatar_url });

const runDirectly = (action) => action();

const MembersModal = ({ workspace, currentUser, isOwner, guard = runDirectly, onMembersChange, onLeft, onClose }) => {
  const members = useResource(() => membershipService.getAll(workspace.id), workspace.id);
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState(null);
  const [confirming, setConfirming] = useState(null);
  const adding = useSubmit(membershipService.add);
  const removing = useSubmit((member) =>
    member.id === currentUser?.id
      ? guard(() => membershipService.remove(workspace.id, member.membership_id))
      : membershipService.remove(workspace.id, member.membership_id)
  );
  const list = members.data ?? [];

  const publish = (next) => {
    members.setData(next);
    onMembersChange(next.map(toUser));
  };

  const handleAdd = async (event) => {
    event.preventDefault();

    const validationError = email.trim() ? validateEmail(email) : "Ingresá el email de la persona.";
    setEmailError(validationError);
    if (validationError) return;

    const result = await adding.submit(workspace.id, email.trim());
    if (!result.ok) return;

    publish([...list, result.data]);
    setEmail("");
    toast.success(`${result.data.name} se sumó a ${workspace.name}.`);
  };

  const handleRemove = async (member) => {
    const result = await removing.submit(member);
    if (!result.ok) return;

    setConfirming(null);

    if (member.id === currentUser?.id) {
      onLeft();
      return;
    }

    publish(list.filter((item) => item.membership_id !== member.membership_id));
    toast.success(`Quitaste a ${member.name} de ${workspace.name}.`);
  };

  const renderActions = (member) => {
    const isSelf = member.id === currentUser?.id;

    if (confirming === member.membership_id) {
      return (
        <div className="member__confirm">
          <span>{isSelf ? `¿Salir de ${workspace.name}?` : `¿Quitar a ${member.name}?`}</span>
          <button
            type="button"
            className="button button--danger button--small"
            onClick={() => handleRemove(member)}
            disabled={removing.pending}
          >
            {isSelf ? "Salir" : "Quitar"}
          </button>
          <button type="button" className="button button--ghost button--small" onClick={() => setConfirming(null)}>
            Cancelar
          </button>
        </div>
      );
    }

    if (isOwner && member.role !== "owner") {
      return (
        <button
          type="button"
          className="button button--ghost button--small button--danger-text"
          aria-label={`Quitar a ${member.name}`}
          onClick={() => setConfirming(member.membership_id)}
        >
          Quitar
        </button>
      );
    }

    if (!isOwner && isSelf) {
      return (
        <button
          type="button"
          className="button button--ghost button--small button--danger-text"
          onClick={() => setConfirming(member.membership_id)}
        >
          Salir del espacio de trabajo
        </button>
      );
    }

    return null;
  };

  return (
    <Modal title={`Miembros de ${workspace.name}`} onClose={onClose}>
      <div className="form">
        {isOwner && (
          <form className="members__add" onSubmit={handleAdd} noValidate>
            <TextField
              label="Agregar por email"
              name="email"
              type="email"
              autoComplete="off"
              placeholder="persona@ejemplo.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              hint="La persona ya tiene que tener una cuenta en Jasber."
              error={emailError}
            />
            <button type="submit" className="button button--primary" disabled={adding.pending}>
              {adding.pending ? "Agregando..." : "Agregar"}
            </button>
          </form>
        )}
        <FormError error={adding.error} />
        {members.status === "loading" && <LoadingState>Cargando miembros...</LoadingState>}
        {members.status === "error" && <ErrorState error={members.error} onRetry={members.reload} />}
        {members.status === "ready" && (
          <ul className="members" aria-label="Miembros">
            {list.map((member) => (
              <li key={member.membership_id} className="member">
                <Avatar name={member.name} src={member.avatar_url} size="sm" />
                <div className="member__info">
                  <span className="member__name">
                    {member.name}
                    {member.id === currentUser?.id && <span className="muted"> (vos)</span>}
                  </span>
                  <span className="member__email">{member.email}</span>
                </div>
                <span className={`member__role member__role--${member.role}`}>{ROLE_LABELS[member.role] ?? member.role}</span>
                {renderActions(member)}
              </li>
            ))}
          </ul>
        )}
        <FormError error={removing.error} />
      </div>
    </Modal>
  );
};

export default MembersModal;
