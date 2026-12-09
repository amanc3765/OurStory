/**
 * Add / Edit / Re-sort History Byte modal (persisted via /api/bytes).
 */

import { buildEraDot, el, safeAccent, showToast } from "../shared/dom.js";
import { createByteApi, updateByteApi } from "./api.js";
import {
  bytesState,
  getAllSubPeriods,
  getAllThemes,
  rebuildBytesIndexes,
} from "./state.js";

let lastEditorFocus = null;

function setEditorError(els, message) {
  els.editorError.textContent = message || "";
  els.editorError.hidden = !message;
}

function renderPeriodPicker(els) {
  const periods = bytesState.meta?.periods || [];
  const btns = periods.map((period) => {
    const active = bytesState.draftPeriod === period.id;
    const btn = el("button", `modal-choice-pill${active ? " is-active" : ""}`);
    btn.type = "button";
    btn.dataset.draftBytePeriod = period.id;
    btn.style.setProperty("--era-color", safeAccent(period.accent));
    btn.append(buildEraDot(), el("span", "", period.label));
    return btn;
  });
  els.editorPeriodPicker.replaceChildren(...btns);
}

function syncDatalists(els) {
  const subOpts = getAllSubPeriods("all").map((sub) => {
    const opt = document.createElement("option");
    opt.value = sub;
    return opt;
  });
  els.editorSubPeriodList.replaceChildren(...subOpts);

  const themeOpts = getAllThemes().map((theme) => {
    const opt = document.createElement("option");
    opt.value = theme;
    return opt;
  });
  els.editorThemeList.replaceChildren(...themeOpts);
}

export function openByteEditor(els, byteId = null) {
  if (!bytesState.editorOpen && document.activeElement instanceof HTMLElement) {
    lastEditorFocus = document.activeElement;
  }

  const existing = byteId
    ? bytesState.bytes.find((b) => b.id === byteId)
    : null;

  bytesState.editorOpen = true;
  bytesState.editingByteId = existing ? existing.id : null;

  const defaultPeriod =
    bytesState.period !== "all"
      ? bytesState.period
      : bytesState.meta?.periods?.[0]?.id || "ancient";

  if (existing) {
    els.editorHeading.textContent = "Edit & Sort Byte";
    els.editorSaveBtn.textContent = "Save Changes";
    els.editorQuestion.value = existing.question || "";
    els.editorExplanation.value = existing.explanation || "";
    bytesState.draftPeriod = existing.period || defaultPeriod;
    els.editorSubPeriod.value = existing.subPeriod || "";
    els.editorTheme.value = existing.theme || "";
    els.editorDate.value = existing.dateLabel || "";
  } else {
    els.editorHeading.textContent = "Add History Byte";
    els.editorSaveBtn.textContent = "Save Byte";
    els.editorQuestion.value = "";
    els.editorExplanation.value = "";
    bytesState.draftPeriod = defaultPeriod;
    els.editorSubPeriod.value =
      bytesState.subPeriod !== "all" ? bytesState.subPeriod : "";
    els.editorTheme.value = bytesState.theme !== "all" ? bytesState.theme : "";
    els.editorDate.value = "";
  }

  setEditorError(els, "");
  renderPeriodPicker(els);
  syncDatalists(els);

  els.editorBackdrop.hidden = false;
  document.body.classList.add("modal-open");
  els.editorQuestion.focus();
}

export function closeByteEditor(els) {
  if (!bytesState.editorOpen) return;
  bytesState.editorOpen = false;
  bytesState.editingByteId = null;
  els.editorBackdrop.hidden = true;
  if (!bytesState.activeByteId) {
    document.body.classList.remove("modal-open");
  }
  if (lastEditorFocus && lastEditorFocus.isConnected) {
    lastEditorFocus.focus();
  }
  lastEditorFocus = null;
}

export async function saveByteDraft(els, onSaved) {
  const question = els.editorQuestion.value.trim();
  const explanation = els.editorExplanation.value.trim();
  const subPeriod = els.editorSubPeriod.value.trim();
  const theme = els.editorTheme.value.trim();
  const dateLabel = els.editorDate.value.trim();

  if (!question) {
    setEditorError(els, "Enter a question or hook for this byte.");
    els.editorQuestion.focus();
    return;
  }
  if (!explanation) {
    setEditorError(els, "Enter a short plain-text explanation.");
    els.editorExplanation.focus();
    return;
  }
  if (!subPeriod) {
    setEditorError(els, "Assign a sub-period (e.g. Vedic, Mughal Empire, Nehru).");
    els.editorSubPeriod.focus();
    return;
  }
  if (!theme) {
    setEditorError(els, "Assign a theme (e.g. Culture, Science, Food).");
    els.editorTheme.focus();
    return;
  }

  const draft = {
    question,
    explanation,
    period: bytesState.draftPeriod,
    subPeriod,
    theme,
    dateLabel,
  };

  els.editorSaveBtn.disabled = true;
  setEditorError(els, "");

  try {
    if (bytesState.editingByteId) {
      const result = await updateByteApi(bytesState.editingByteId, draft);
      const idx = bytesState.bytes.findIndex((b) => b.id === bytesState.editingByteId);
      if (idx !== -1) bytesState.bytes[idx] = result.byte;
      if (result.meta) bytesState.meta = result.meta;
      rebuildBytesIndexes();
      closeByteEditor(els);
      showToast("History byte updated.", "success");
      if (onSaved) onSaved(result.byte.id);
    } else {
      const result = await createByteApi(draft);
      bytesState.bytes.push(result.byte);
      if (result.meta) bytesState.meta = result.meta;
      rebuildBytesIndexes();
      closeByteEditor(els);
      showToast("New history byte saved.", "success");
      if (onSaved) onSaved(result.byte.id);
    }
  } catch (err) {
    setEditorError(els, err instanceof Error ? err.message : "Could not save byte.");
  } finally {
    els.editorSaveBtn.disabled = false;
  }
}

export function bindByteEditorEvents(els, onSaved) {
  els.editorCloseBtn.addEventListener("click", () => closeByteEditor(els));
  els.editorCancelBtn.addEventListener("click", () => closeByteEditor(els));
  els.editorBackdrop.addEventListener("click", (e) => {
    if (e.target === els.editorBackdrop) closeByteEditor(els);
  });

  els.editorPeriodPicker.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-draft-byte-period]");
    if (!btn) return;
    bytesState.draftPeriod = btn.dataset.draftBytePeriod;
    renderPeriodPicker(els);
  });

  els.editorSaveBtn.addEventListener("click", () => saveByteDraft(els, onSaved));

  els.editorDialog.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      saveByteDraft(els, onSaved);
    }
  });
}
