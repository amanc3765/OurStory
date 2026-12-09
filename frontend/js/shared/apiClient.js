/**
 * Shared local API client for OurStory.
 * Automatically adds the localhost CSRF protection header on mutating calls
 * and normalizes server JSON error messages.
 */

const LOCAL_CLIENT_HEADER = "X-OurStory-Client";

async function parseErrorMessage(response, fallback) {
  try {
    const payload = await response.json();
    if (payload && typeof payload.error === "string") {
      return payload.error;
    }
  } catch {
    // Ignore non-JSON error responses
  }
  return fallback;
}

export async function apiRequest(url, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = { ...(options.headers || {}) };
  let body = options.body;

  if (method !== "GET" && method !== "HEAD") {
    headers[LOCAL_CLIENT_HEADER] = "local";
  }

  if (body !== undefined && typeof body !== "string") {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }

  const response = await fetch(url, {
    method,
    headers,
    body,
    cache: "no-store",
  });

  if (!response.ok) {
    const message = await parseErrorMessage(
      response,
      `Request failed (HTTP ${response.status})`
    );
    throw new Error(message);
  }

  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return response.json();
  }
  return null;
}

export const apiGet = (url) => apiRequest(url, { method: "GET" });
export const apiPost = (url, body) => apiRequest(url, { method: "POST", body });
export const apiPut = (url, body) => apiRequest(url, { method: "PUT", body });
export const apiDelete = (url) => apiRequest(url, { method: "DELETE" });
