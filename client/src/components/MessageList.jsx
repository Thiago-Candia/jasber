import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Virtuoso } from "react-virtuoso";
import { findFirstUnreadId } from "../utils/lastSeen";
import Message from "./Message";
import { EmptyState, ErrorState, MessageListSkeleton } from "./StatusView";

const GROUP_WINDOW_MS = 5 * 60 * 1000;
const BOTTOM_THRESHOLD = 80;

const startsGroup = (message, previous) => {
  if (!previous || previous.sender?.id !== message.sender?.id) return true;

  return new Date(message.created_at) - new Date(previous.created_at) > GROUP_WINDOW_MS;
};

const START_INDEX = 1_000_000;
const OLDER_SKELETON_ROWS = [
  { name: 20, lines: [72] },
  { name: 16, lines: [84, 46] }
];

const keyOf = (message) => message.clientId ?? message.id;

const Spacer = () => <div className="message-list__spacer" />;

const OlderMessagesSkeleton = ({ loading }) => (
  <div className="message-list__older" role="status" aria-busy={loading}>
    {loading && <span className="visually-hidden">Cargando mensajes anteriores...</span>}
    {OLDER_SKELETON_ROWS.map((row, index) => (
      <div key={index} className="skeleton-message" aria-hidden="true">
        <span className="skeleton skeleton--avatar" />
        <div className="skeleton-message__lines">
          <span className="skeleton skeleton--line" style={{ width: `${row.name}%` }} />
          {row.lines.map((width, lineIndex) => (
            <span key={lineIndex} className="skeleton skeleton--line" style={{ width: `${width}%` }} />
          ))}
        </div>
      </div>
    ))}
  </div>
);

const ListHeader = ({ context }) => {
  if (context?.olderStatus === "error") {
    return (
      <div className="message-list__older message-list__older--error" role="alert">
        <span>No se pudieron cargar los mensajes anteriores.</span>
        <button type="button" className="button button--secondary" onClick={context.onLoadOlder}>
          Reintentar
        </button>
      </div>
    );
  }

  if (context?.hasMore) return <OlderMessagesSkeleton loading={context.olderStatus === "loading"} />;

  return <Spacer />;
};

const virtuosoComponents = { Header: ListHeader, Footer: Spacer };

const appendedCount = (messages, previousLastKey) => {
  if (previousLastKey == null) return 0;

  const index = messages.findLastIndex((message) => keyOf(message) === previousLastKey);

  return index === -1 ? 0 : messages.length - 1 - index;
};

const useFirstItemIndex = (messages) => {
  const firstKey = messages.length > 0 ? keyOf(messages[0]) : null;
  const [anchor, setAnchor] = useState({ firstKey, firstItemIndex: START_INDEX });

  if (anchor.firstKey === firstKey) return anchor.firstItemIndex;

  const shift = messages.findIndex((message) => keyOf(message) === anchor.firstKey);
  const firstItemIndex = shift > 0 ? anchor.firstItemIndex - shift : anchor.firstItemIndex;

  setAnchor({ firstKey, firstItemIndex });

  return firstItemIndex;
};
const followOutput = (isAtBottom) => (isAtBottom ? "smooth" : false);

const JumpToLatest = ({ unseen, onClick }) => (
  <m.button
    type="button"
    className="jump-to-latest"
    onClick={onClick}
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: 8 }}
    transition={{ duration: 0.18 }}
  >
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M11 4v12.2l-4.6-4.6L5 13l7 7 7-7-1.4-1.4-4.6 4.6V4z" />
    </svg>
    <span>Ir al último mensaje</span>
    {unseen > 0 && (
      <span className="jump-to-latest__badge" aria-label={`${unseen} ${unseen === 1 ? "mensaje nuevo" : "mensajes nuevos"}`}>
        {unseen}
      </span>
    )}
  </m.button>
);

const LoadedMessageList = ({
  messages,
  currentUserId,
  lastSeen,
  reactions,
  onToggleReaction,
  onReply,
  onRetrySend,
  onDiscard,
  onDelete,
  hasMore = false,
  olderStatus = "idle",
  onLoadOlder
}) => {
  const virtuosoRef = useRef(null);
  const atBottomRef = useRef(true);
  const previousLastKeyRef = useRef(messages.length > 0 ? keyOf(messages[messages.length - 1]) : null);
  const firstItemIndex = useFirstItemIndex(messages);
  const animatedRef = useRef(new Set());
  const [initialKeys] = useState(() => new Set(messages.map(keyOf)));
  const [firstUnreadId] = useState(() => findFirstUnreadId(messages, lastSeen, currentUserId));
  const [initialIndex] = useState(() => {
    const index = messages.findIndex((message) => message.id === firstUnreadId);

    return index >= 0 ? { index, align: "start" } : { index: "LAST", align: "end" };
  });
  const [isAtBottom, setIsAtBottom] = useState(initialIndex.index === "LAST");
  const [unseen, setUnseen] = useState(0);

  const scrollToLatest = useCallback((behavior = "smooth") => {
    virtuosoRef.current?.scrollToIndex({ index: "LAST", align: "end", behavior });
  }, []);

  useEffect(() => {
    const added = appendedCount(messages, previousLastKeyRef.current);
    previousLastKeyRef.current = messages.length > 0 ? keyOf(messages[messages.length - 1]) : null;
    if (added <= 0) return;

    if (messages[messages.length - 1].localStatus) {
      scrollToLatest();
    } else if (!atBottomRef.current) {
      setUnseen((count) => count + added);
    }
  }, [messages, scrollToLatest]);

  const handleAtBottomChange = useCallback((atBottom) => {
    atBottomRef.current = atBottom;
    setIsAtBottom(atBottom);
    if (atBottom) setUnseen(0);
  }, []);

  const headerContext = useMemo(() => ({ hasMore, olderStatus, onLoadOlder }), [hasMore, olderStatus, onLoadOlder]);

  const handleStartReached = useCallback(() => {
    if (hasMore && olderStatus === "idle") onLoadOlder?.();
  }, [hasMore, olderStatus, onLoadOlder]);

  const renderItem = (index, message) => {
    const key = keyOf(message);
    const position = index - firstItemIndex;
    const isOlderPage = index < START_INDEX;
    const isGroupStart = message.id === firstUnreadId || startsGroup(message, messages[position - 1]);

    return (
      <Message
        message={message}
        isGroupStart={isGroupStart}
        showUnreadDivider={message.id === firstUnreadId}
        animateEntry={!isOlderPage && !initialKeys.has(key) && !animatedRef.current.has(key)}
        onEntryAnimated={() => animatedRef.current.add(key)}
        reactions={reactions[message.id]}
        currentUserId={currentUserId}
        onToggleReaction={onToggleReaction}
        onReply={onReply}
        onRetrySend={onRetrySend}
        onDiscard={onDiscard}
        onDelete={onDelete}
      />
    );
  };

  return (
    <div className="message-list">
      <div className="message-list__viewport">
        <Virtuoso
          ref={virtuosoRef}
          role="log"
          aria-label="Mensajes"
          data={messages}
          firstItemIndex={firstItemIndex}
          computeItemKey={(index, message) => keyOf(message)}
          initialTopMostItemIndex={initialIndex}
          startReached={handleStartReached}
          context={headerContext}
          followOutput={followOutput}
          atBottomStateChange={handleAtBottomChange}
          atBottomThreshold={BOTTOM_THRESHOLD}
          components={virtuosoComponents}
          itemContent={renderItem}
        />
      </div>
      <AnimatePresence>
        {!isAtBottom && <JumpToLatest unseen={unseen} onClick={() => scrollToLatest()} />}
      </AnimatePresence>
    </div>
  );
};

const MessageList = ({ status, messages, error, errorMessage, onRetry, ...rest }) => {
  if (status === "loading") {
    return (
      <div className="message-list message-list--centered">
        <MessageListSkeleton>Cargando mensajes...</MessageListSkeleton>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="message-list message-list--centered">
        <ErrorState error={error} message={errorMessage} onRetry={onRetry} />
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="message-list message-list--centered">
        <EmptyState title="Todavía no hay mensajes.">
          <p>Escribí el primero para empezar la conversación.</p>
        </EmptyState>
      </div>
    );
  }

  return <LoadedMessageList messages={messages} {...rest} />;
};

export default MessageList;
