import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { addAttachments, formatBytes } from "../utils/attachments";
import { applyFormat } from "../utils/messageFormat";

const insertWithHistory = (text) => {
  try {
    return typeof document.execCommand === "function" && document.execCommand("insertText", false, text);
  } catch {
    return false;
  }
};

const FORMAT_BUTTONS = [
  { format: "bold", label: "Negrita", hint: "Ctrl/Cmd+B", shortcuts: "Control+B Meta+B", content: <strong>B</strong> },
  { format: "italic", label: "Cursiva", hint: "Ctrl/Cmd+I", shortcuts: "Control+I Meta+I", content: <em>I</em> },
  { format: "strike", label: "Tachado", content: <s>S</s> },
  { format: "code", label: "Código en línea", content: <code>{"<>"}</code> },
  { format: "block", label: "Bloque de código", content: <code>{"{ }"}</code> }
];

const MessageComposer = ({ placeholder, onSend, onBodyChange, disabled, replyTo, onCancelReply }) => {
  const [body, setBody] = useState("");
  const [files, setFiles] = useState([]);
  const [fileErrors, setFileErrors] = useState([]);
  const formRef = useRef(null);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);
  const selectionRef = useRef(null);
  const trimmed = body.trim();
  const canSend = (Boolean(trimmed) || files.length > 0) && !disabled;

  useEffect(() => {
    if (replyTo) inputRef.current?.focus();
  }, [replyTo]);

  useLayoutEffect(() => {
    const selection = selectionRef.current;

    if (!selection || !inputRef.current) return;

    selectionRef.current = null;
    inputRef.current.focus();
    inputRef.current.setSelectionRange(selection.selectionStart, selection.selectionEnd);
  }, [body]);

  const applyFormatting = (format) => {
    const input = inputRef.current;

    if (!input || disabled) return;

    const result = applyFormat(body, input.selectionStart, input.selectionEnd, format);
    input.focus();

    if (insertWithHistory(result.inserted)) {
      input.setSelectionRange(result.selectionStart, result.selectionEnd);
      return;
    }

    selectionRef.current = result;
    setBody(result.value);
  };

  const addFiles = (incoming) => {
    const result = addAttachments(files, incoming);

    setFiles(result.files);
    setFileErrors(result.errors);
  };

  const removeFile = (file) => {
    setFiles((current) => current.filter((item) => item !== file));
    setFileErrors([]);
    inputRef.current?.focus();
  };

  const handleFileChange = (event) => {
    addFiles(Array.from(event.target.files ?? []));
    event.target.value = "";
    inputRef.current?.focus();
  };

  const handlePaste = (event) => {
    const pasted = Array.from(event.clipboardData?.files ?? []);

    if (pasted.length === 0) return;

    event.preventDefault();
    addFiles(pasted);
  };

  const handleDrop = (event) => {
    const dropped = Array.from(event.dataTransfer?.files ?? []);

    if (dropped.length === 0) return;

    event.preventDefault();
    if (!disabled) addFiles(dropped);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!canSend) return;

    onSend(trimmed, files);
    setBody("");
    setFiles([]);
    setFileErrors([]);
  };

  const handleKeyDown = (event) => {
    const key = event.key.toLowerCase();

    const isShortcut =
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing &&
      (key === "b" || key === "i");

    if (isShortcut) {
      event.preventDefault();
      applyFormatting(key === "b" ? "bold" : "italic");
    } else if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      formRef.current?.requestSubmit();
    } else if (event.key === "Escape" && replyTo) {
      onCancelReply?.();
    }
  };

  return (
    <form
      ref={formRef}
      className="composer"
      onSubmit={handleSubmit}
      onDragOver={(event) => event.preventDefault()}
      onDrop={handleDrop}
    >
      {replyTo && (
        <div className="composer__reply">
          <p className="composer__reply-text">
            Respondiendo a <strong>{replyTo.name}</strong>: <span className="muted">{replyTo.snippet}</span>
          </p>
          <button type="button" className="icon-button composer__reply-cancel" onClick={onCancelReply} aria-label="Cancelar respuesta">
            <span aria-hidden="true">×</span>
          </button>
        </div>
      )}
      {files.length > 0 && (
        <ul className="composer__files" aria-label="Archivos por enviar">
          {files.map((file) => (
            <li key={`${file.name}-${file.size}-${file.lastModified}`} className="composer__file">
              <span className="composer__file-name">{file.name}</span>
              <span className="composer__file-size">{formatBytes(file.size)}</span>
              <button
                type="button"
                className="icon-button composer__file-remove"
                onClick={() => removeFile(file)}
                aria-label={`Quitar ${file.name}`}
              >
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="composer__toolbar" role="group" aria-label="Formato de texto">
        {FORMAT_BUTTONS.map(({ format, label, hint, shortcuts, content }) => (
          <button
            key={format}
            type="button"
            className="icon-button composer__format"
            onClick={() => applyFormatting(format)}
            disabled={disabled}
            aria-label={label}
            aria-keyshortcuts={shortcuts}
            onMouseDown={(event) => event.preventDefault()}
            title={hint ? `${label} (${hint})` : label}
          >
            <span aria-hidden="true">{content}</span>
          </button>
        ))}
      </div>
      <div className="composer__box">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          hidden
          aria-label="Elegir archivos para adjuntar"
          onChange={handleFileChange}
          disabled={disabled}
        />
        <button
          type="button"
          className="icon-button composer__attach"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled}
          aria-label="Adjuntar archivos"
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
            <path
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              d="m21 11.5-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9"
            />
          </svg>
        </button>
        <textarea
          ref={inputRef}
          className="composer__input"
          aria-label="Mensaje"
          placeholder={placeholder}
          rows={1}
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
            onBodyChange?.(event.target.value);
          }}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          disabled={disabled}
        />
        <button type="submit" className="composer__send" disabled={!canSend} aria-label="Enviar mensaje">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
            <path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z" />
          </svg>
        </button>
      </div>
      {fileErrors.length > 0 && (
        <ul className="composer__file-errors" role="alert">
          {fileErrors.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
    </form>
  );
};

export default MessageComposer;
