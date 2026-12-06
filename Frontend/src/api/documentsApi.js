import apiClient from "./client";
import { extractFilenameFromDisposition } from "../utils/formatters";

export async function uploadDocument(file, onUploadProgress) {
  const formData = new FormData();
  formData.append("file", file);

  const { data } = await apiClient.post("/api/documents/upload", formData, {
    onUploadProgress: (event) => {
      if (onUploadProgress && event.total) {
        onUploadProgress(Math.round((event.loaded * 100) / event.total));
      }
    },
  });
  return data;
}

export async function listDocuments() {
  const { data } = await apiClient.get("/api/documents");
  return data;
}

export async function getDocumentById(id) {
  const { data } = await apiClient.get(`/api/documents/${id}`);
  return data;
}

export async function previewDocumentBlob(id, pageNumber = 1) {
  const response = await apiClient.get(`/api/documents/${id}/preview`, {
    params: { page: pageNumber },
    responseType: "blob",
  });
  return {
    blob: response.data,
    contentType: response.headers["content-type"] || response.data.type,
    pageNumber: Number(response.headers["x-preview-page"]) || pageNumber,
    pageCount: Number(response.headers["x-preview-page-count"]) || 1,
    filename: extractFilenameFromDisposition(
      response.headers["content-disposition"],
      "document"
    ),
  };
}

export async function downloadDocumentBlob(id, fallbackName = "document") {
  const response = await apiClient.get(`/api/documents/${id}/download`, {
    responseType: "blob",
  });
  return {
    blob: response.data,
    filename: extractFilenameFromDisposition(
      response.headers["content-disposition"],
      fallbackName
    ),
  };
}

export async function getDocumentHistory(id) {
  const { data } = await apiClient.get(`/api/documents/${id}/history`);
  return data;
}

export async function deleteDocument(id) {
  const { data } = await apiClient.delete(`/api/documents/${id}`);
  return data;
}
