export const MAX_FORMAT_LENGTH = 20000;

const MARKS = { "*": "bold", _: "italic", "~": "strike" };
const URL_START = /https?:\/\/[^\s<>]{1,2048}/iy;
const BLOCK = /```\n?([\s\S]*?)```/g;
const TRAILING = new Set([".", ",", ";", ":", "!", "?", "'", '"', "*", "_", "~", "]"]);
const WORD = /[\p{L}\p{N}]/u;

const isSpace = (char) => char === undefined || /\s/.test(char);
const isWord = (char) => char !== undefined && WORD.test(char);

const trimmedLength = (raw) => {
  let end = raw.length;
  let opens = 0;
  let closes = 0;

  for (const char of raw) {
    if (char === "(") opens += 1;
    else if (char === ")") closes += 1;
  }

  for (;;) {
    const last = raw[end - 1];

    if (TRAILING.has(last)) {
      end -= 1;
    } else if (last === ")" && closes > opens) {
      closes -= 1;
      end -= 1;
    } else {
      return end;
    }
  }
};

const isHttpUrl = (value) => {
  try {
    const { protocol, username, password } = new URL(value);

    return (protocol === "http:" || protocol === "https:") && !username && !password;
  } catch {
    return false;
  }
};

const matchUrl = (text, index, state) => {
  if ((text[index] !== "h" && text[index] !== "H") || isWord(text[index - 1])) return null;
  if (index < state.urlFailedUntil) return null;

  URL_START.lastIndex = index;

  const match = URL_START.exec(text);
  if (!match) return null;

  const url = match[0].slice(0, trimmedLength(match[0]));

  if (url.length > url.indexOf("//") + 2 && isHttpUrl(url)) return url;

  state.urlFailedUntil = index + match[0].length;

  return null;
};

const matchCode = (text, index) => {
  if (text[index] !== "`") return null;

  const end = text.indexOf("`", index + 1);
  if (end <= index + 1 || text.slice(index + 1, end).includes("\n")) return null;

  return end;
};

const skipLiteral = (text, index, state) => {
  const codeEnd = matchCode(text, index);
  if (codeEnd !== null) return codeEnd + 1;

  const url = matchUrl(text, index, state);

  return url ? index + url.length : index;
};

const findClosing = (text, start, marker, state) => {
  let index = start + 1;

  while (index < text.length && text[index] !== "\n") {
    const skipped = skipLiteral(text, index, state);

    if (skipped > index) {
      index = skipped;
    } else {
      if (text[index] === marker && index > start + 1 && !isSpace(text[index - 1]) && !isWord(text[index + 1])) {
        return index;
      }
      index += 1;
    }
  }

  return -1;
};

const lineEnd = (text, index) => {
  const end = text.indexOf("\n", index);

  return end === -1 ? text.length : end;
};

const canOpen = (text, index) =>
  !isSpace(text[index + 1]) && text[index + 1] !== text[index] && !isWord(text[index - 1]);

const parseInline = (text) => {
  const nodes = [];
  const failedUntil = {};
  const state = { urlFailedUntil: -1 };
  let buffer = "";
  let index = 0;

  const flush = () => {
    if (buffer) nodes.push({ type: "text", value: buffer });
    buffer = "";
  };

  while (index < text.length) {
    const char = text[index];
    const codeEnd = matchCode(text, index);

    if (codeEnd !== null) {
      flush();
      nodes.push({ type: "code", value: text.slice(index + 1, codeEnd) });
      index = codeEnd + 1;
      continue;
    }

    const url = matchUrl(text, index, state);

    if (url) {
      flush();
      nodes.push({ type: "link", href: url, value: url });
      index += url.length;
      continue;
    }

    if (MARKS[char] && !(failedUntil[char] > index) && canOpen(text, index)) {
      const end = findClosing(text, index, char, state);

      if (end !== -1) {
        flush();
        nodes.push({ type: MARKS[char], children: parseInline(text.slice(index + 1, end)) });
        index = end + 1;
        continue;
      }

      failedUntil[char] = lineEnd(text, index);
    }

    buffer += char;
    index += 1;
  }

  flush();

  return nodes;
};

export const parseMessage = (text = "", limit = MAX_FORMAT_LENGTH) => {
  if (!text) return [];
  if (text.length > limit) return [{ type: "text", value: text }];

  const nodes = [];
  let last = 0;
  let afterBlock = false;

  const pushInline = (end, beforeBlock) => {
    let segment = text.slice(last, end);

    if (afterBlock && segment.startsWith("\n")) segment = segment.slice(1);
    if (beforeBlock && segment.endsWith("\n")) segment = segment.slice(0, -1);

    nodes.push(...parseInline(segment));
  };

  for (const match of text.matchAll(BLOCK)) {
    if (!match[1].trim()) continue;

    pushInline(match.index, true);
    nodes.push({ type: "block", value: match[1].replace(/\n$/, "") });
    last = match.index + match[0].length;
    afterBlock = true;
  }

  pushInline(text.length, false);

  return nodes;
};

const flatten = (nodes) =>
  nodes.map((node) => (node.children ? flatten(node.children) : node.value)).join("");

export const toPlainText = (text = "", limit = MAX_FORMAT_LENGTH) => flatten(parseMessage(text, limit));

export const FORMATS = {
  bold: { before: "*", after: "*" },
  italic: { before: "_", after: "_" },
  strike: { before: "~", after: "~" },
  code: { before: "`", after: "`" },
  block: { before: "```\n", after: "\n```" }
};

export const applyFormat = (value, selectionStart, selectionEnd, format) => {
  const { before, after } = FORMATS[format];
  const selected = value.slice(selectionStart, selectionEnd);

  const inserted = before + selected + after;

  return {
    inserted,
    value: value.slice(0, selectionStart) + inserted + value.slice(selectionEnd),
    selectionStart: selectionStart + before.length,
    selectionEnd: selectionStart + before.length + selected.length
  };
};
