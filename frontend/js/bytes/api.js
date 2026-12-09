/**
 * Bytes REST API adapter (/api/bytes -> data/bytes.json).
 */

import { apiDelete, apiGet, apiPost, apiPut } from "../shared/apiClient.js";

export function fetchBytesPayload() {
  return apiGet("/api/bytes");
}

export function createByteApi(draft) {
  return apiPost("/api/bytes", draft);
}

export function updateByteApi(byteId, draft) {
  return apiPut(`/api/bytes/${encodeURIComponent(byteId)}`, draft);
}

export function deleteByteApi(byteId) {
  return apiDelete(`/api/bytes/${encodeURIComponent(byteId)}`);
}
