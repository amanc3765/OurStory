/**
 * Byte Focus Reader modal: prev/next nav, hash routing (#byte/<id>),
 * share link copy, edit/delete hooks, and focus restoration. Reused from Sutra.
 */

import { safeAccent } from "../shared/dom.js";
import { buildThreePills } from "./filters.js";
import {
  bytesState,
  getOrderedVisibleBytes,
  getPeriodMeta,
} from "./state.js";

const BASE_TITLE = document.title;
let lastFocusedElement = null;
let copyFeedbackTimer = null;

function getNavigationList() {
  const visible = getOrderedVisibleBytes();
  if (visible.some((b) => b.id === bytesState.activeByteId)) {
    return visible;
  }
  return bytesState.bytes;
}

export function openByte(els, byteId, updateHash = true) {
  const item = bytesState.bytes.find((b) => b.id === byteId);
  if (!item) return;

  if (!bytesState.activeByteId && document.activeElement instanceof HTMLElement) {
    lastFocusedElement = document.activeElement;
  }

  bytesState.activeByteId = item.id;
  const periodMeta = getPeriodMeta(item.period);
  const navList = getNavigationList();
  const idx = navList.findIndex((b) => b.id === item.id);

  els.readerDialog.style.setProperty("--era-color", safeAccent(periodMeta.accent));
  els.readerPosition.textContent = `${idx + 1} / ${navList.length}`;
  els.readerPrev.disabled = navList.length <= 1;
  els.readerNext.disabled = navList.length <= 1;

  els.readerDate.textContent = item.dateLabel || "";
  els.readerDate.hidden = !item.dateLabel;
  els.readerHook.textContent = item.question;
  els.readerExplanation.textContent = item.explanation;

  els.readerTags.replaceChildren(...buildThreePills(item, periodMeta, "reader"));

  els.readerBackdrop.hidden = false;
  document.body.classList.add("modal-open");
  document.title = `${item.question} — OurStory`;
  els.readerScroll.scrollTop = 0;
  els.readerDialog.focus();

  if (updateHash) {
    const targetHash = `#byte/${encodeURIComponent(item.id)}`;
    if (window.location.hash !== targetHash) {
      history.pushState(null, "", targetHash);
    }
  }
}

export function closeByte(els, updateHash = true) {
  if (!bytesState.activeByteId) return;
  bytesState.activeByteId = null;
  els.readerBackdrop.hidden = true;
  if (!bytesState.editorOpen) {
    document.body.classList.remove("modal-open");
  }
  document.title = BASE_TITLE;

  if (updateHash && window.location.hash.startsWith("#byte/")) {
    history.pushState(null, "", "#bytes");
  }

  if (lastFocusedElement && lastFocusedElement.isConnected) {
    lastFocusedElement.focus();
  }
  lastFocusedElement = null;
}

export function stepByte(els, delta) {
  if (!bytesState.activeByteId) return;
  const navList = getNavigationList();
  if (navList.length <= 1) return;
  const currentIdx = navList.findIndex((b) => b.id === bytesState.activeByteId);
  const nextIdx = (currentIdx + delta + navList.length) % navList.length;
  openByte(els, navList[nextIdx].id);
}

export async function copyShareLink(els) {
  const label = els.readerCopyLink.querySelector("span");
  if (!label) return;

  try {
    await navigator.clipboard.writeText(window.location.href);
    label.textContent = "Copied!";
  } catch {
    label.textContent = "Copy URL from bar";
  }

  if (copyFeedbackTimer !== null) {
    window.clearTimeout(copyFeedbackTimer);
  }
  copyFeedbackTimer = window.setTimeout(() => {
    label.textContent = "Share link";
    copyFeedbackTimer = null;
  }, 1800);
}
