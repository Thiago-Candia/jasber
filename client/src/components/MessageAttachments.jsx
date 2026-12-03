import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useObjectUrl } from "../hooks/useObjectUrl";
import { attachmentService } from "../services";
import { formatBytes, isPreviewableImage } from "../utils/attachments";
import { errorMessage } from "../utils/errors";

const useAttachmentBlob = (attachment, enabled) => {
  const [state, setState] = useState({ blob: null, failed: false });
  const { id, file } = attachment;

  useEffect(() => {
    if (!enabled || file) return undefined;

    let active = true;

    attachmentService.download(id)
      .then((blob) => active && setState({ blob, failed: false }))
      .catch(() => active && setState({ blob: null, failed: true }));

    return () => {
      active = false;
    };
  }, [id, file, enabled]);

  return { blob: file ?? state.blob, failed: state.failed };
};

const saveBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const Attachment = ({ attachment }) => {
  const isLocal = Boolean(attachment.file);
  const isImage = isPreviewableImage(attachment);
  const { blob, failed } = useAttachmentBlob(attachment, isImage);
  const previewUrl = useObjectUrl(isImage ? blob : null);
  const [downloading, setDownloading] = useState(false);
  const size = formatBytes(attachment.byte_size);

  const handleDownload = async () => {
    setDownloading(true);

    try {
      saveBlob(blob ?? (await attachmentService.download(attachment.id)), attachment.filename);
    } catch (error) {
      toast.error(`No se pudo descargar ${attachment.filename}: ${errorMessage(error)}`);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <li className={isImage ? "attachment attachment--image" : "attachment"}>
      {isImage && (
        <div className="attachment__preview">
          {previewUrl ? (
            <img src={previewUrl} alt={attachment.filename} />
          ) : (
            <span className="attachment__placeholder">
              {failed ? "No se pudo cargar la imagen" : "Cargando imagen…"}
            </span>
          )}
        </div>
      )}
      <div className="attachment__row">
        <svg className="attachment__icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
            d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zm0 0v5h5"
          />
        </svg>
        <span className="attachment__info">
          <span className="attachment__name">{attachment.filename}</span>
          {size && <span className="attachment__size">{size}</span>}
        </span>
        {!isLocal && (
          <button
            type="button"
            className="icon-button attachment__download"
            onClick={handleDownload}
            disabled={downloading}
            aria-label={`Descargar ${attachment.filename}`}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
              <path
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 20h14"
              />
            </svg>
          </button>
        )}
      </div>
    </li>
  );
};

const MessageAttachments = ({ attachments }) => {
  if (!attachments?.length) return null;

  return (
    <ul className="attachments" aria-label="Archivos adjuntos">
      {attachments.map((attachment) => (
        <Attachment key={attachment.id} attachment={attachment} />
      ))}
    </ul>
  );
};

export default MessageAttachments;
