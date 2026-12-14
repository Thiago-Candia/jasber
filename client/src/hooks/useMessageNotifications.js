import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  conversationKey,
  describeNotification,
  MESSAGE_NOTIFIED,
  notificationPermission
} from "../utils/notifications";

const emptyState = (workspaceId) => ({ workspaceId, counts: {}, activity: {}, sequence: 0 });

const isVisible = () => document.visibilityState !== "hidden";

const showSystemNotification = ({ title, body }, key, onOpen) => {
  if (isVisible() || notificationPermission() !== "granted") return;

  try {
    const notification = new window.Notification(title, { body, tag: key, icon: "/icon-192.png" });

    notification.onclick = () => {
      window.focus();
      onOpen();
      notification.close();
    };
  } catch {}
};

export const useMessageNotifications = (workspaceId, activeKey, openConversation) => {
  const [state, setState] = useState(() => emptyState(workspaceId));
  const [permission, setPermission] = useState(notificationPermission);
  const activeRef = useRef(activeKey);
  const openRef = useRef(openConversation);

  useEffect(() => {
    activeRef.current = activeKey;
    openRef.current = openConversation;
  });

  const current = state.workspaceId === workspaceId ? state : emptyState(workspaceId);

  const clear = useCallback(
    (key) =>
      setState((previous) => {
        if (previous.workspaceId !== workspaceId || !previous.counts[key]) return previous;

        const counts = { ...previous.counts };
        delete counts[key];
        return { ...previous, counts };
      }),
    [workspaceId]
  );

  useEffect(() => {
    if (!activeKey) return undefined;

    const clearIfVisible = () => {
      if (isVisible()) clear(activeKey);
    };

    clearIfVisible();
    document.addEventListener("visibilitychange", clearIfVisible);
    return () => document.removeEventListener("visibilitychange", clearIfVisible);
  }, [activeKey, clear]);

  const handleEvent = useCallback(
    (event) => {
      if (event?.event !== MESSAGE_NOTIFIED || !event.channel || !event.message?.sender) return;

      const key = conversationKey(event);
      const watching = key === activeRef.current && isVisible();

      setState((previous) => {
        const base = previous.workspaceId === workspaceId ? previous : emptyState(workspaceId);
        const sequence = base.sequence + 1;

        return {
          workspaceId,
          sequence,
          activity: { ...base.activity, [key]: sequence },
          counts: watching ? base.counts : { ...base.counts, [key]: (base.counts[key] ?? 0) + 1 }
        };
      });

      if (watching) return;

      const description = describeNotification(event);
      const open = () => openRef.current?.(key);

      showSystemNotification(description, key, open);
      toast(description.title, {
        description: description.body,
        action: { label: "Ver", onClick: open }
      });
    },
    [workspaceId]
  );

  const requestPermission = useCallback(async () => {
    if (notificationPermission() === "unsupported") return;

    try {
      setPermission(await window.Notification.requestPermission());
    } catch {
      setPermission(notificationPermission());
    }
  }, []);

  return {
    unreadCounts: current.counts,
    activity: current.activity,
    handleEvent,
    permission,
    requestPermission
  };
};
