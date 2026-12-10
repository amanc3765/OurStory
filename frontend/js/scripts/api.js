/**
 * Video Scripts REST API client (/api/scripts -> SQLite scripts table).
 */

import { apiDelete, apiGet, apiPost, apiPut } from "../shared/apiClient.js";

export function fetchScripts() {
  return apiGet("/api/scripts");
}

export function createScriptApi(draft) {
  return apiPost("/api/scripts", draft);
}

export function updateScriptApi(scriptId, updates) {
  return apiPut(`/api/scripts/${scriptId}`, updates);
}

export function deleteScriptApi(scriptId) {
  return apiDelete(`/api/scripts/${scriptId}`);
}
