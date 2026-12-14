import { sameId } from "./format";

export const latestReadableId = (messages) => {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];

    if (!message.localStatus && Number.isInteger(message.id)) return message.id;
  }

  return null;
};

export const findFirstUnreadId = (messages, lastReadMessageId, currentUserId) => {
  if (!lastReadMessageId) return null;

  const unread = messages.find(
    (message) =>
      !message.localStatus &&
      Number(message.id) > lastReadMessageId &&
      !(currentUserId != null && sameId(message.sender?.id, currentUserId))
  );

  return unread?.id ?? null;
};
