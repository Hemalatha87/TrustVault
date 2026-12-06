import apiClient from "./client";

export async function getHealthStatus() {
  const { data } = await apiClient.get("/api/health", { skipAuth: true });
  return data;
}

export async function registerUser(payload) {
  const { data } = await apiClient.post("/api/auth/register", payload, {
    skipAuth: true,
  });
  return data;
}

export async function loginUser(payload) {
  const { data } = await apiClient.post("/api/auth/login", payload, {
    skipAuth: true,
  });
  return data;
}

export async function getCurrentUser() {
  const { data } = await apiClient.get("/api/auth/me");
  return data;
}

export async function logoutUser() {
  const { data } = await apiClient.post("/api/auth/logout");
  return data;
}
