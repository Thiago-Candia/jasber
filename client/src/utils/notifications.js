export const MESSAGE_NOTIFIED = "message.notified";

const PREVIEW_LENGTH = 120;

export const conversationKey = ({ channel, message }) =>
  channel.kind === "direct" ? `dm:${message.sender.id}` : `channel:${channel.id}`;

export const conversationPath = (key) => key.replace(":", "/");

export const activeConversationKey = (pathname) => {
  const match = pathname.match(/\/(channel|dm)\/(\d+)\/?$/);
  return match ? `${match[1]}:${match[2]}` : null;
};

const preview = (message) => {
  const body = message.body?.trim() ?? "";

  if (!body) return message.attachments?.length ? "Envió un archivo." : "Envió un mensaje.";
  return body.length > PREVIEW_LENGTH ? `${body.slice(0, PREVIEW_LENGTH - 1)}…` : body;
};

export const describeNotification = ({ channel, message }) => ({
  title: channel.kind === "direct" ? message.sender.name : `${message.sender.name} en #${channel.name}`,
  body: preview(message)
});

export const byRecentActivity = (activity) => (a, b) => (activity[b] ?? 0) - (activity[a] ?? 0);

export const notificationPermission = () =>
  typeof window.Notification === "undefined" ? "unsupported" : window.Notification.permission;
