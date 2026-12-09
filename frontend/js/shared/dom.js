/**
 * Safe DOM primitives shared across OurStory.
 * Uses createElement and textContent exclusively (zero innerHTML).
 */

const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;
export const DEFAULT_ACCENT = "#D49A52";

export function el(tagName, className, text) {
  const node = document.createElement(tagName);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  return node;
}

export function safeAccent(color) {
  return typeof color === "string" && HEX_COLOR_RE.test(color)
    ? color
    : DEFAULT_ACCENT;
}

export function buildEraDot() {
  const dot = el("span", "era-dot");
  dot.setAttribute("aria-hidden", "true");
  return dot;
}

export function showToast(message, variant = "info", durationMs = 2800) {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const cls =
    variant === "error"
      ? "toast toast--error"
      : variant === "success"
        ? "toast toast--success"
        : "toast";
  const toast = el("div", cls, message);
  container.append(toast);
  window.setTimeout(() => {
    toast.remove();
  }, durationMs);
}
