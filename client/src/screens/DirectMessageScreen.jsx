import { useOutletContext, useParams } from "react-router-dom";
import Conversation from "../components/Conversation";
import { EmptyState } from "../components/StatusView";
import { directMessageService, unreadService } from "../services";
import { sameId } from "../utils/format";

const DirectMessageScreen = () => {
  const { user_id: userId } = useParams();
  const { workspace, user, presence = {}, unread, onAccessLost } = useOutletContext();
  const member = workspace.members?.find((item) => sameId(item.id, userId));

  if (!member) {
    return (
      <EmptyState title="Persona no encontrada.">
        <p>No es miembro de este espacio de trabajo.</p>
      </EmptyState>
    );
  }

  const isSelf = member.id === user?.id;
  const readEntry = unread?.entries[`dm:${member.id}`];

  return (
    <Conversation
      key={`${workspace.id}-${member.id}`}
      currentUser={user}
      storageKey={`dm-${workspace.id}-${member.id}`}
      readStatus={unread?.status}
      lastReadMessageId={readEntry?.last_read_message_id ?? null}
      markRead={
        unread && ((messageId) => unreadService.markDirectRead(workspace.id, member.id, messageId).then(unread.apply))
      }
      title={isSelf ? `${member.name} (vos)` : member.name}
      subtitle={isSelf ? "Tu espacio personal: notas y borradores" : member.email}
      presence={presence[member.id]}
      placeholder={`Escribe un mensaje a ${member.name}`}
      loadMessages={() => directMessageService.getMessages(workspace.id, member.id)}
      sendMessage={(body, files) => directMessageService.sendMessage(workspace.id, member.id, body, files)}
      realtimePath={directMessageService.realtimePath(workspace.id, member.id)}
      onAccessLost={onAccessLost}
    />
  );
};

export default DirectMessageScreen;
