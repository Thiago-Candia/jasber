import { useCallback, useEffect, useId, useState } from "react";
import { messageService } from "../services";
import { useMessages } from "../hooks/useMessages";
import { useReactions } from "../hooks/useReactions";
import { useTypingNotifier, useTypingPeople } from "../hooks/useTyping";
import { latestTimestamp, readLastSeen, writeLastSeen } from "../utils/lastSeen";
import { toPlainText } from "../utils/messageFormat";
import ConfirmDialog from "./ConfirmDialog";
import MessageComposer from "./MessageComposer";
import MessageList from "./MessageList";
import PresenceDot from "./PresenceDot";
import TypingIndicator from "./TypingIndicator";

const SNIPPET_LENGTH = 80;

const buildSnippet = (body = "") => {
  const text = toPlainText(body.replace(/^> [^\n]*\n/, ""));
  const firstLine = text.split("\n")[0];

  return firstLine.length > SNIPPET_LENGTH ? `${firstLine.slice(0, SNIPPET_LENGTH)}…` : firstLine;
};

const Conversation = ({
  title,
  subtitle,
  presence = null,
  placeholder,
  loadMessages,
  sendMessage,
  describeError,
  currentUser,
  storageKey,
  realtimePath,
  onAccessLost,
  headerActions = null
}) => {
  const titleId = useId();
  const currentUserId = currentUser?.id ?? null;
  const typingPeople = useTypingPeople(currentUserId);
  const { status, messages, error, reload, send, retry, discard, remove, connection, publish } = useMessages({
    loadMessages,
    sendMessage,
    removeMessage: messageService.remove,
    currentUser,
    realtimePath,
    onAccessLost,
    onSignal: typingPeople.receive
  });
  const typingNotifier = useTypingNotifier(publish);
  const { reactions, toggle } = useReactions(storageKey, currentUserId);
  const [lastSeen] = useState(() => readLastSeen(storageKey));
  const [replyTo, setReplyTo] = useState(null);
  const [messageToDelete, setMessageToDelete] = useState(null);
  const deleteTarget = messageToDelete && messages.some((item) => item.id === messageToDelete.id) ? messageToDelete : null;

  useEffect(() => {
    if (status === "ready") writeLastSeen(storageKey, latestTimestamp(messages));
  }, [status, messages, storageKey]);

  const handleReply = useCallback((message) => {
    const sender = message.sender || {};

    const snippet = buildSnippet(message.body) || message.attachments?.[0]?.filename || "Archivo adjunto";

    setReplyTo({ name: sender.name || sender.email || "Usuario", snippet });
  }, []);

  const handleSend = (body, files = []) => {
    const text = replyTo ? `> ${replyTo.name}: ${replyTo.snippet}\n${body}` : body;

    setReplyTo(null);
    typingNotifier.stop();

    return send(text, files);
  };

  return (
    <section className="conversation" aria-labelledby={titleId}>
      <header className="conversation__header">
        <div className="conversation__heading">
          <div className="conversation__title-row">
            <h1 id={titleId} className="conversation__title">
              {title}
            </h1>
            <PresenceDot status={presence} />
          </div>
          {subtitle && <p className="conversation__subtitle">{subtitle}</p>}
          <p className="conversation__connection" role="status">
            {connection === "reconnecting" && "Sin conexión en vivo. Reconectando…"}
          </p>
        </div>
        {headerActions && <div className="conversation__actions">{headerActions}</div>}
      </header>
      <MessageList
        status={status}
        messages={messages}
        errorMessage={status === "error" ? describeError?.(error) : null}
        error={error}
        onRetry={reload}
        currentUserId={currentUserId}
        lastSeen={lastSeen}
        reactions={reactions}
        onToggleReaction={toggle}
        onReply={handleReply}
        onRetrySend={retry}
        onDiscard={discard}
        onDelete={setMessageToDelete}
      />
      <TypingIndicator names={typingPeople.names} />
      <MessageComposer
        placeholder={placeholder}
        onSend={handleSend}
        onBodyChange={typingNotifier.change}
        disabled={status !== "ready"}
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
      />
      {deleteTarget && (
        <ConfirmDialog
          title="Borrar mensaje"
          confirmLabel="Borrar mensaje"
          onConfirm={() => {
            setMessageToDelete(null);
            void remove(deleteTarget);
          }}
          onClose={() => setMessageToDelete(null)}
        >
          <p>Se borra el mensaje, con sus adjuntos, para todas las personas de la conversación. No se puede deshacer.</p>
        </ConfirmDialog>
      )}
    </section>
  );
};

export default Conversation;
