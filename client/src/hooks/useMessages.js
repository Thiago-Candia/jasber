import { useCallback, useEffect, useRef, useState } from "react";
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

const mergeHistory = (fetched, local) => {
  const clientIds = new Map(local.filter((item) => !item.localStatus).map((item) => [item.id, item.clientId]));
  const fetchedIds = new Set(fetched.map((item) => item.id));
  const history = fetched.map((item) => (clientIds.get(item.id) ? { ...item, clientId: clientIds.get(item.id) } : item));

  return [...history, ...local.filter((item) => item.localStatus && !fetchedIds.has(item.id))];
};

export const useMessages = ({ loadMessages, sendMessage, currentUser, realtimePath = null, onAccessLost = null }) => {
  const { status, data, error, reload, setData } = useResource(loadMessages);
  const [connection, setConnection] = useState(realtimePath ? "connecting" : "idle");
  const loadRef = useRef(loadMessages);
  const sendRef = useRef(sendMessage);
  const userRef = useRef(currentUser);
  const statusRef = useRef(status);
  const accessLostRef = useRef(onAccessLost);
  const pendingEventsRef = useRef([]);

  useEffect(() => {
    loadRef.current = loadMessages;
    sendRef.current = sendMessage;
    userRef.current = currentUser;
    statusRef.current = status;
    accessLostRef.current = onAccessLost;
  });

  const messages = Array.isArray(data) ? data : [];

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
        const fetched = await loadRef.current();

        if (active && Array.isArray(fetched)) setData((previous) => mergeHistory(fetched, previous ?? []));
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

  return { status, messages, error, reload, send, retry, discard, connection };
};
