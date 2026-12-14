import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CLOSE_NOT_FOUND, openRealtime } from "../services/realtime";
import { localAttachments } from "../utils/attachments";
import { errorMessage } from "../utils/errors";
import { useResource } from "./useResource";

let sequence = 0;
const newClientId = () => `local-${Date.now()}-${++sequence}`;

const attachmentCount = (message) => message.attachments?.length ?? 0;

const isOwnEcho = (draft, message, userId) =>
  draft.localStatus === "sending" &&
  draft.body === message.body &&
  attachmentCount(draft) === attachmentCount(message) &&
  message.sender?.id === userId;

const applyEvent = (list, event, userId) => {
  if (event.event === "message.deleted") {
    return list.some((item) => item.id === event.message_id)
      ? list.filter((item) => item.id !== event.message_id)
      : list;
  }

  const message = event.event === "message.created" ? event.message : null;

  if (!message || list.some((item) => item.id === message.id)) return list;

  const draftIndex = list.findIndex((item) => isOwnEcho(item, message, userId));

  if (draftIndex === -1) return [...list, message];

  return list.map((item, index) =>
    index === draftIndex ? { ...message, clientId: item.clientId, justSent: true } : item
  );
};

const timeOf = (message) => Date.parse(message.created_at) || 0;

const comesAfter = (item, message) =>
  Boolean(item.localStatus) ||
  timeOf(item) > timeOf(message) ||
  (timeOf(item) === timeOf(message) && Number(item.id) > Number(message.id));

export const toPage = (result) =>
  Array.isArray(result)
    ? { messages: result, hasMore: false }
    : { messages: Array.isArray(result?.messages) ? result.messages : [], hasMore: Boolean(result?.hasMore) };

const oldestSavedId = (list) => list.find((item) => !item.localStatus)?.id ?? null;

const keepsLoadedHistory = (fetched, saved) =>
  fetched.length > 0 && saved.some((item) => fetched.some((message) => message.id === item.id));

export const mergeHistory = (fetched, local, { hasMore = false } = {}) => {
  const saved = local.filter((item) => !item.localStatus);
  const clientIds = new Map(saved.map((item) => [item.id, item.clientId]));
  const fetchedIds = new Set(fetched.map((item) => item.id));
  const history = fetched.map((item) => (clientIds.get(item.id) ? { ...item, clientId: clientIds.get(item.id) } : item));
  const older =
    hasMore && keepsLoadedHistory(fetched, saved)
      ? saved.filter((item) => !fetchedIds.has(item.id) && comesAfter(fetched[0], item))
      : [];

  return [...older, ...history, ...local.filter((item) => item.localStatus && !fetchedIds.has(item.id))];
};

export const prependOlder = (list, older, before) => {
  if (oldestSavedId(list) !== before) return list;

  const ids = new Set(list.map((item) => item.id));
  const fresh = older.filter((item) => !ids.has(item.id));

  return fresh.length > 0 ? [...fresh, ...list] : list;
};

const insertInOrder = (list, message) => {
  const position = list.findIndex((item) => comesAfter(item, message));

  return position === -1 ? [...list, message] : [...list.slice(0, position), message, ...list.slice(position)];
};

export const useMessages = ({
  loadMessages,
  sendMessage,
  removeMessage,
  currentUser,
  realtimePath = null,
  onAccessLost = null
}) => {
  const loadRef = useRef(loadMessages);
  const [hasMore, setHasMore] = useState(false);
  const [olderStatus, setOlderStatus] = useState("idle");
  const { status, data, error, reload, setData } = useResource(async () => {
    const page = toPage(await loadRef.current());

    setHasMore(page.hasMore);
    setOlderStatus("idle");

    return page.messages;
  });
  const [connection, setConnection] = useState(realtimePath ? "connecting" : "idle");
  const sendRef = useRef(sendMessage);
  const removeRef = useRef(removeMessage);
  const userRef = useRef(currentUser);
  const statusRef = useRef(status);
  const accessLostRef = useRef(onAccessLost);
  const pendingEventsRef = useRef([]);
  const deletedIdsRef = useRef(new Set());
  const hasMoreRef = useRef(hasMore);
  const loadingOlderRef = useRef(false);

  useEffect(() => {
    loadRef.current = loadMessages;
    sendRef.current = sendMessage;
    removeRef.current = removeMessage;
    userRef.current = currentUser;
    statusRef.current = status;
    accessLostRef.current = onAccessLost;
    hasMoreRef.current = hasMore;
  });

  const messages = Array.isArray(data) ? data : [];
  const messagesRef = useRef(messages);

  useEffect(() => {
    messagesRef.current = messages;
  });

  useEffect(() => {
    if (status !== "ready" || pendingEventsRef.current.length === 0) return;

    const events = pendingEventsRef.current;
    pendingEventsRef.current = [];

    setData((previous) => events.reduce((list, event) => applyEvent(list, event, userRef.current?.id), previous ?? []));
  }, [status, setData]);

  useEffect(() => {
    if (!realtimePath) return undefined;

    let active = true;

    const resync = async () => {
      try {
        const page = toPage(await loadRef.current());

        if (!active) return;

        const visible = page.messages.filter((item) => !deletedIdsRef.current.has(item.id));
        const previous = messagesRef.current;
        const keepsOlder = page.hasMore && keepsLoadedHistory(visible, previous.filter((item) => !item.localStatus));

        setData((list) => mergeHistory(visible, list ?? [], { hasMore: page.hasMore }));
        if (!keepsOlder) setHasMore(page.hasMore);
      } catch {}
    };

    const close = openRealtime(realtimePath, {
      onEvent: (event) => {
        if (!active) return;

        if (statusRef.current === "ready") {
          setData((previous) => applyEvent(previous ?? [], event, userRef.current?.id));
        } else {
          pendingEventsRef.current.push(event);
        }
      },
      onStatus: (next, code) => {
        if (!active) return;

        setConnection(next);
        if (next === "open" && statusRef.current === "ready") resync();
        if (next === "closed" && code === CLOSE_NOT_FOUND) (accessLostRef.current ?? reload)();
      }
    });

    return () => {
      active = false;
      pendingEventsRef.current = [];
      close();
    };
  }, [realtimePath, setData, reload]);

  const loadOlder = useCallback(async () => {
    const before = oldestSavedId(messagesRef.current);

    if (!hasMoreRef.current || loadingOlderRef.current || before == null || statusRef.current !== "ready") return;

    loadingOlderRef.current = true;
    setOlderStatus("loading");

    try {
      const page = toPage(await loadRef.current({ before }));
      const older = page.messages.filter((item) => !deletedIdsRef.current.has(item.id));

      setData((previous) => prependOlder(previous ?? [], older, before));
      setHasMore(page.hasMore);
      setOlderStatus("idle");
    } catch {
      setOlderStatus("error");
    } finally {
      loadingOlderRef.current = false;
    }
  }, [setData]);

  const deliver = useCallback(
    async (body, files, clientId) => {
      try {
        const saved = await (files.length > 0 ? sendRef.current(body, files) : sendRef.current(body));

        setData((previous) => {
          const list = previous ?? [];
          const duplicated = saved?.id != null && list.some((item) => item.id === saved.id && item.clientId !== clientId);

          if (duplicated) return list.filter((item) => item.clientId !== clientId);

          return list.map((item) =>
            item.clientId === clientId ? { ...saved, id: saved?.id ?? clientId, clientId, justSent: true } : item
          );
        });
      } catch (caught) {
        setData((previous) =>
          (previous ?? []).map((item) =>
            item.clientId === clientId ? { ...item, localStatus: "failed", sendError: errorMessage(caught) } : item
          )
        );
      }
    },
    [setData]
  );

  const send = useCallback(
    (body, files = []) => {
      const clientId = newClientId();
      const draft = {
        id: clientId,
        clientId,
        body,
        files,
        attachments: localAttachments(files, clientId),
        created_at: new Date().toISOString(),
        sender: userRef.current ?? null,
        localStatus: "sending"
      };

      setData((previous) => [...(previous ?? []), draft]);

      return deliver(body, files, clientId);
    },
    [setData, deliver]
  );

  const retry = useCallback(
    (message) => {
      setData((previous) =>
        (previous ?? []).map((item) =>
          item.clientId === message.clientId ? { ...item, localStatus: "sending", sendError: null } : item
        )
      );

      return deliver(message.body, message.files ?? [], message.clientId);
    },
    [setData, deliver]
  );

  const discard = useCallback(
    (message) => setData((previous) => (previous ?? []).filter((item) => item.clientId !== message.clientId)),
    [setData]
  );

  const remove = useCallback(
    async (message) => {
      if (!messagesRef.current.some((item) => item.id === message.id)) return;

      deletedIdsRef.current.add(message.id);
      setData((previous) => (previous ?? []).filter((item) => item.id !== message.id));

      try {
        await removeRef.current(message.id);
      } catch (caught) {
        if (caught?.status === 404) return;

        deletedIdsRef.current.delete(message.id);
        setData((previous) => {
          const list = previous ?? [];

          return list.some((item) => item.id === message.id) ? list : insertInOrder(list, message);
        });
        toast.error(`No se pudo borrar el mensaje. ${errorMessage(caught)}`);
      }
    },
    [setData]
  );

  return {
    status,
    messages,
    error,
    reload,
    send,
    retry,
    discard,
    remove,
    connection,
    hasMore,
    olderStatus,
    loadOlder
  };
};
