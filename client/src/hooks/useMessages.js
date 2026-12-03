import { useCallback, useEffect, useRef } from "react";
import { localAttachments } from "../utils/attachments";
import { errorMessage } from "../utils/errors";
import { useResource } from "./useResource";

let sequence = 0;
const newClientId = () => `local-${Date.now()}-${++sequence}`;

export const useMessages = ({ loadMessages, sendMessage, currentUser }) => {
  const { status, data, error, reload, setData } = useResource(loadMessages);
  const sendRef = useRef(sendMessage);
  const userRef = useRef(currentUser);

  useEffect(() => {
    sendRef.current = sendMessage;
    userRef.current = currentUser;
  });

  const messages = Array.isArray(data) ? data : [];

  const deliver = useCallback(
    async (body, files, clientId) => {
      try {
        const saved = await (files.length > 0 ? sendRef.current(body, files) : sendRef.current(body));

        setData((previous) => {
          const list = previous ?? [];
          const alreadyThere = saved?.id && list.some((item) => item.id === saved.id);

          if (alreadyThere) return list.filter((item) => item.clientId !== clientId);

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

  return { status, messages, error, reload, send, retry, discard };
};
