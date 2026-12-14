import { useOutletContext, useParams } from "react-router-dom";
import Conversation from "../components/Conversation";
import { EmptyState, ErrorState, MessageListSkeleton } from "../components/StatusView";
import { channelService, unreadService } from "../services";
import { errorMessage } from "../utils/errors";
import { sameId } from "../utils/format";

const describeChannelError = (error) =>
  error?.status === 404 ? "No tenés acceso a los mensajes de este canal." : errorMessage(error);

const ChannelScreen = () => {
  const { channel_id: channelId } = useParams();
  const { channels, workspace, user, unread, isOwner, openChannelModal, onAccessLost } = useOutletContext();

  if (channels.status === "loading") return <MessageListSkeleton>Cargando canal...</MessageListSkeleton>;
  if (channels.status === "error") return <ErrorState error={channels.error} onRetry={channels.reload} />;

  const channel = channels.data.find((item) => sameId(item.id, channelId));

  if (!channel) {
    return (
      <EmptyState title="Canal no encontrado.">
        <p>Elegí otro canal en la barra lateral.</p>
      </EmptyState>
    );
  }

  const readEntry = unread?.entries[`channel:${channel.id}`];

  return (
    <Conversation
      key={channel.id}
      currentUser={user}
      storageKey={`channel-${workspace.id}-${channel.id}`}
      readStatus={unread?.status}
      lastReadMessageId={readEntry?.last_read_message_id ?? null}
      markRead={unread && ((messageId) => unreadService.markChannelRead(channel.id, messageId).then(unread.apply))}
      title={`# ${channel.name}`}
      subtitle="Canal del espacio de trabajo"
      placeholder={`Escribe un mensaje en #${channel.name}`}
      loadMessages={() => channelService.getMessages(channel.id)}
      sendMessage={(body, files) => channelService.sendMessage(channel.id, body, files)}
      realtimePath={channelService.realtimePath(channel.id)}
      onAccessLost={onAccessLost}
      describeError={describeChannelError}
      headerActions={
        isOwner && (
          <>
            <button
              type="button"
              className="button button--ghost button--small"
              aria-label={`Renombrar #${channel.name}`}
              onClick={() => openChannelModal("rename-channel", channel)}
            >
              Renombrar
            </button>
            <button
              type="button"
              className="button button--ghost button--small button--danger-text"
              aria-label={`Borrar #${channel.name}`}
              onClick={() => openChannelModal("delete-channel", channel)}
            >
              Borrar
            </button>
          </>
        )
      }
    />
  );
};

export default ChannelScreen;
