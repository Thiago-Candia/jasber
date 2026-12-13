export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_BYTES = 72;
export const RECOMMENDED_PASSWORD_LENGTH = 12;

const encoder = new TextEncoder();

export const passwordBytes = (password) => encoder.encode(password).length;

export const characterCount = (password) => Array.from(password).length;

const REQUIREMENTS = [
  {
    id: "min-length",
    required: true,
    label: `Al menos ${MIN_PASSWORD_LENGTH} caracteres`,
    test: (password) => characterCount(password) >= MIN_PASSWORD_LENGTH
  },
  {
    id: "max-bytes",
    required: true,
    label: `Como máximo ${MAX_PASSWORD_BYTES} bytes`,
    test: (password) => passwordBytes(password) <= MAX_PASSWORD_BYTES
  },
  {
    id: "mixed-case",
    required: false,
    label: "Mayúsculas y minúsculas",
    test: (password) => /\p{Lu}/u.test(password) && /\p{Ll}/u.test(password)
  },
  {
    id: "number",
    required: false,
    label: "Al menos un número",
    test: (password) => /\p{Nd}/u.test(password)
  },
  {
    id: "symbol",
    required: false,
    label: "Al menos un símbolo",
    test: (password) => /[^\p{L}\p{N}\s]/u.test(password)
  },
  {
    id: "long",
    required: false,
    label: `${RECOMMENDED_PASSWORD_LENGTH} caracteres o más`,
    test: (password) => characterCount(password) >= RECOMMENDED_PASSWORD_LENGTH
  }
];

export const STRENGTH_LABELS = { weak: "Débil", medium: "Media", strong: "Fuerte" };

const levelFor = (meetsMinimums, recommendationsMet) => {
  if (!meetsMinimums || recommendationsMet <= 1) return "weak";
  if (recommendationsMet <= 3) return "medium";
  return "strong";
};

export const evaluatePassword = (password) => {
  const requirements = REQUIREMENTS.map(({ id, required, label, test }) => ({
    id,
    required,
    label,
    met: Boolean(password) && test(password)
  }));
  const meetsMinimums = requirements.filter((item) => item.required).every((item) => item.met);
  const recommendationsMet = requirements.filter((item) => !item.required && item.met).length;

  return {
    requirements,
    meetsMinimums,
    level: password ? levelFor(meetsMinimums, recommendationsMet) : null
  };
};
