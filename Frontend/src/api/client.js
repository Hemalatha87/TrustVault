import axios from "axios";

export const TOKEN_STORAGE_KEY = "trustvault_token";
export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

let onUnauthorizedCallback = null;

export function setUnauthorizedHandler(handler) {
  onUnauthorizedCallback = handler;
}

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
});

apiClient.interceptors.request.use((config) => {
  if (!config.skipAuth) {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const isAuthAttempt =
      error?.config?.url?.includes("/api/auth/login") ||
      error?.config?.url?.includes("/api/auth/register") ||
      error?.config?.skipAuth;

    if (status === 401 && !isAuthAttempt && typeof onUnauthorizedCallback === "function") {
      onUnauthorizedCallback();
    }
    return Promise.reject(error);
  }
);

export default apiClient;
