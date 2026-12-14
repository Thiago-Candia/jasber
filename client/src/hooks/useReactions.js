import { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { reactionService } from "../services";
import { errorMessage } from "../utils/errors";
import { fromApi, hasReacted, setReaction, toApi } from "../utils/reactions";

const converted = new WeakMap();
const EMPTY = Object.freeze([]);

const confirmedOf = (message) => {
  if (!message.reactions?.length) return EMPTY;
  if (!converted.has(message.reactions)) converted.set(message.reactions, fromApi(message.reactions));

  return converted.get(message.reactions);
};

const applyPending = (reactions, operations = [], userId) =>
  operations.reduce((list, { emoji, reacted }) => setReaction(list, emoji, userId, reacted), reactions);

let sequence = 0;

export const useReactions = ({ messages, updateMessage, currentUserId }) => {
  const [pending, setPending] = useState({});
  const queuesRef = useRef(new Map());

  const reactions = useMemo(() => {
    const byMessage = {};

    for (const message of messages) {
      const confirmed = confirmedOf(message);
      byMessage[message.id] = pending[message.id] ? applyPending(confirmed, pending[message.id], currentUserId) : confirmed;
    }

    return byMessage;
  }, [messages, pending, currentUserId]);

  const settle = useCallback(
    (messageId, id) =>
      setPending((previous) => {
        const remaining = (previous[messageId] ?? []).filter((operation) => operation.id !== id);
        const next = { ...previous, [messageId]: remaining };

        if (remaining.length === 0) delete next[messageId];

        return next;
      }),
    []
  );

  const toggle = useCallback(
    (messageId, emoji) => {
      const message = messages.find((item) => item.id === messageId);

      if (!message || message.localStatus) return;

      const current = (reactions[messageId] ?? EMPTY).find((item) => item.emoji === emoji);
      const reacted = !(current && hasReacted(current, currentUserId));
      const operation = { id: ++sequence, emoji, reacted };
      const key = `${messageId}:${emoji}`;

      setPending((previous) => ({ ...previous, [messageId]: [...(previous[messageId] ?? []), operation] }));

      const send = () => (reacted ? reactionService.add(messageId, emoji) : reactionService.remove(messageId, emoji));
      const request = (queuesRef.current.get(key) ?? Promise.resolve())
        .then(send)
        .then(() => {
          updateMessage(messageId, (item) => ({
            ...item,
            reactions: toApi(setReaction(fromApi(item.reactions), emoji, currentUserId, reacted))
          }));
        })
        .catch((caught) => {
          toast.error(`No se pudo guardar la reacción. ${errorMessage(caught)}`);
        })
        .finally(() => {
          settle(messageId, operation.id);
          if (queuesRef.current.get(key) === request) queuesRef.current.delete(key);
        });

      queuesRef.current.set(key, request);
    },
    [messages, reactions, updateMessage, currentUserId, settle]
  );

  return { reactions, toggle };
};
