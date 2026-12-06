import apiClient from "./client";
import { extractFilenameFromDisposition } from "../utils/formatters";

export async function shareWithUser(payload) {
  const { data } = await apiClient.post("/api/shares", payload);
  return data;
}

export async function createShareLink(payload) {
  const { data } = await apiClient.post("/api/shares/link", payload);
  return data;
}

export async function getSentShares() {
  const { data } = await apiClient.get("/api/shares/sent");
  return data;
}

export async function getReceivedShares() {
  const { data } = await apiClient.get("/api/shares/received");
  return data;
}

export async function updateSharePermission(shareId, permission) {
  const { data } = await apiClient.patch(`/api/shares/${shareId}/permission`, {
    permission,
  });
  return data;
}

export async function revokeShare(shareId) {
  const { data } = await apiClient.delete(`/api/shares/${shareId}`);
  return data;
}

export async function getShareLinkInfo(token) {
  const { data } = await apiClient.get(`/api/shares/link/${token}`, {
    skipAuth: true,
  });
  return data;
}

export async function accessShareLinkBlob(token, payload, fallbackName = "document") {
  const response = await apiClient.post(
    `/api/shares/link/${token}/access`,
    payload,
    {
      skipAuth: true,
      responseType: "blob",
    }
  );
  return {
    blob: response.data,
    contentType: response.headers["content-type"] || response.data.type,
    pageNumber: Number(response.headers["x-preview-page"]) || payload.page || 1,
    pageCount: Number(response.headers["x-preview-page-count"]) || 1,
    filename: extractFilenameFromDisposition(
      response.headers["content-disposition"],
      fallbackName
    ),
  };
}
