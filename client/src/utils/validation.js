import {
  MAX_PASSWORD_BYTES,
  MIN_PASSWORD_LENGTH,
  characterCount,
  passwordBytes
} from "./passwordStrength";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const validateEmail = (email) => {
  if (!email.trim()) return "Ingresá tu email.";
  if (!EMAIL_PATTERN.test(email.trim())) return "Ingresá un email válido.";
  return null;
};

export const validateRequired = (value, message) => (value.trim() ? null : message);

export const validateNewPassword = (password) => {
  if (!password) return "Ingresá una contraseña.";
  if (characterCount(password) < MIN_PASSWORD_LENGTH) {
    return `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  }
  if (passwordBytes(password) > MAX_PASSWORD_BYTES) {
    return `La contraseña no puede superar los ${MAX_PASSWORD_BYTES} bytes.`;
  }
  return null;
};

export const validatePasswordConfirmation = (password, confirmation) =>
  password === confirmation ? null : "Las contraseñas no coinciden.";

export const validateImage = (file) => {
  if (!file) return null;
  if (!file.type.startsWith("image/")) return "El archivo tiene que ser una imagen.";
  if (file.size > MAX_IMAGE_BYTES) return "La imagen no puede pesar más de 5 MB.";
  return null;
};

export const collectErrors = (checks) =>
  Object.fromEntries(Object.entries(checks).filter(([, message]) => Boolean(message)));
