export const MAX_ATTACHMENT_MB = 10;
export const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_MESSAGE = 10;

const BLOCKED_EXTENSIONS = new Set([
  ".exe",
  ".msi",
  ".bat",
  ".cmd",
  ".com",
  ".scr",
  ".ps1",
  ".vbs",
  ".js",
  ".jar",
  ".sh",
  ".dll"
]);

const extensionOf = (filename = "") => {
  const dot = filename.lastIndexOf(".");

  return dot > 0 ? filename.slice(dot).toLowerCase() : "";
};

const sameFile = (a, b) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

export const addAttachments = (current, incoming) => {
  const files = [...current];
  const errors = [];

  for (const file of incoming) {
    if (files.some((item) => sameFile(item, file))) continue;

    if (BLOCKED_EXTENSIONS.has(extensionOf(file.name))) {
      errors.push(`${file.name}: ese tipo de archivo no está permitido.`);
    } else if (file.size > MAX_ATTACHMENT_BYTES) {
      errors.push(`${file.name}: supera el máximo de ${MAX_ATTACHMENT_MB} MB.`);
    } else if (files.length >= MAX_ATTACHMENTS_PER_MESSAGE) {
      errors.push(`Podés adjuntar hasta ${MAX_ATTACHMENTS_PER_MESSAGE} archivos por mensaje.`);
      break;
    } else {
      files.push(file);
    }
  }

  return { files, errors };
};

const UNITS = ["B", "KB", "MB", "GB"];

export const formatBytes = (bytes) => {
  if (!Number.isFinite(bytes) || bytes < 0) return "";

  let value = bytes;
  let unit = 0;

  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }

  const rounded = unit === 0 || value >= 10 ? Math.round(value) : Math.round(value * 10) / 10;

  return `${String(rounded).replace(".", ",")} ${UNITS[unit]}`;
};

const PREVIEWABLE_IMAGES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"]);

export const isPreviewableImage = (attachment) => PREVIEWABLE_IMAGES.has(attachment?.content_type);

export const localAttachments = (files, clientId) =>
  files.map((file, index) => ({
    id: `${clientId}-${index}`,
    filename: file.name,
    content_type: file.type,
    byte_size: file.size,
    file
  }));

export const buildMessageBody = (body, files = []) => {
  if (files.length === 0) return { body };

  const form = new FormData();

  if (body) form.append("body", body);
  files.forEach((file) => form.append("files", file));

  return form;
};
