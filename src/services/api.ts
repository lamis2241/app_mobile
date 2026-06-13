import axios from "axios";

// Instance axios dynamique (baseURL injectée au runtime via setApiConfig)
const API = axios.create({
  headers: {
    Accept: "application/json",
  },
});

let token: string | null = null;

// ── Injecté depuis AppContext après scan QR ──────────────────────────────────
export const setApiConfig = (config: {
  baseURL: string;
  apiKey: string;
  authorization: string;
} | null) => {
  if (config) {
    API.defaults.baseURL = config.baseURL;
    API.defaults.headers.common["X-API-KEY"] = config.apiKey;
    API.defaults.headers.common["Authorization"] = config.authorization;
  } else {
    delete API.defaults.baseURL;
    delete API.defaults.headers.common["X-API-KEY"];
    delete API.defaults.headers.common["Authorization"];
  }
};

// ── Injecté depuis AppContext après login ────────────────────────────────────
export const setAuthToken = (newToken: string | null) => {
  token = newToken;
};

API.interceptors.request.use(
  (config) => {
    config.headers = config.headers || {};
    if (token && !config.headers["X-TOKEN"]) {
      config.headers["X-TOKEN"] = token;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

export default API;