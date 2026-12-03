const trimSlashes = (url) => url.replace(/\/+$/, "");

const API_URL = trimSlashes(import.meta.env.VITE_URL_API || "http://localhost:3000");

const WS_URL = trimSlashes(import.meta.env.VITE_URL_WS || API_URL.replace(/^http/i, "ws"));

const ENVIRONMENT = {
  API_URL,
  WS_URL
};

export default ENVIRONMENT;
