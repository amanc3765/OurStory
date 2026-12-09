/**
 * Bytes workspace feature orchestrator.
 * Owns DOM bindings, filtering, sorting, reader modal, and CRUD editor.
 */

import { showToast } from "../shared/dom.js";
import { showConfirm } from "../shared/modals.js";
import { deleteByteApi, fetchBytesPayload } from "./api.js";
import {
  bindByteEditorEvents,
  closeByteEditor,
  openByteEditor,
} from "./editor.js";
import {
  renderBytesStats,
  renderPeriodFilters,
  renderSubPeriodFilters,
  renderThemeFilters,
} from "./filters.js";
import { renderBytesGrid, renderBytesLoadError } from "./grid.js";
import { closeByte, copyShareLink, openByte, stepByte } from "./reader.js";
import {
  bytesState,
  getFilteredBytes,
  initBytesStore,
  rebuildBytesIndexes,
  reconcileSubPeriod,
  resetBytesFilterState,
} from "./state.js";

let els = null;

function queryElements() {
  return {
    tabCount: document.getElementById("tab-bytes-count"),
    searchInput: document.getElementById("bytes-search-input"),
    addBtn: document.getElementById("bytes-add-btn"),
    randomBtn: document.getElementById("bytes-random-btn"),

    heroStats: document.getElementById("bytes-hero-stats"),
    periodFilters: document.getElementById("bytes-period-filters"),
    periodSummary: document.getElementById("bytes-period-summary"),
    subPeriodFilters: document.getElementById("bytes-subperiod-filters"),
    toggleSubPeriodsBtn: document.getElementById("bytes-toggle-subperiods-btn"),
    themeFilters: document.getElementById("bytes-theme-filters"),
    resultsCount: document.getElementById("bytes-results-count"),
    activeChips: document.getElementById("bytes-active-chips"),
    sortSelect: document.getElementById("bytes-sort-select"),
    clearFiltersBtn: document.getElementById("bytes-clear-filters-btn"),
    emptyResetBtn: document.getElementById("bytes-empty-reset-btn"),
    byteGrid: document.getElementById("bytes-grid"),
    emptyState: document.getElementById("bytes-empty-state"),

    readerBackdrop: document.getElementById("byte-reader-backdrop"),
    readerDialog: document.getElementById("byte-reader-dialog"),
    readerScroll: document.getElementById("byte-reader-scroll"),
    readerClose: document.getElementById("byte-reader-close"),
    readerPrev: document.getElementById("byte-reader-prev"),
    readerNext: document.getElementById("byte-reader-next"),
    readerPosition: document.getElementById("byte-reader-position"),
    readerCopyLink: document.getElementById("byte-reader-copy-link"),
    readerEdit: document.getElementById("byte-reader-edit"),
    readerDelete: document.getElementById("byte-reader-delete"),
    readerDate: document.getElementById("byte-reader-date"),
    readerHook: document.getElementById("byte-reader-hook"),
    readerExplanation: document.getElementById("byte-reader-explanation"),
    readerTags: document.getElementById("byte-reader-tags"),

    editorBackdrop: document.getElementById("byte-editor-backdrop"),
    editorDialog: document.getElementById("byte-editor-dialog"),
    editorHeading: document.getElementById("byte-editor-heading"),
    editorCloseBtn: document.getElementById("byte-editor-close"),
    editorQuestion: document.getElementById("byte-question-input"),
    editorExplanation: document.getElementById("byte-explanation-input"),
    editorPeriodPicker: document.getElementById("byte-period-picker"),
    editorSubPeriod: document.getElementById("byte-subperiod-input"),
    editorSubPeriodList: document.getElementById("byte-subperiod-datalist"),
    editorTheme: document.getElementById("byte-theme-input"),
    editorThemeList: document.getElementById("byte-theme-datalist"),
    editorDate: document.getElementById("byte-date-input"),
    editorError: document.getElementById("byte-editor-error"),
    editorCancelBtn: document.getElementById("byte-editor-cancel"),
    editorSaveBtn: document.getElementById("byte-editor-save"),
  };
}

export function renderAllBytes() {
  if (!els) return;
  renderBytesStats(els);
  renderPeriodFilters(els);
  renderSubPeriodFilters(els);
  renderThemeFilters(els);
  renderBytesGrid(els);
}

export function resetBytesFilters() {
  if (!els) return;
  resetBytesFilterState();
  els.searchInput.value = "";
  renderAllBytes();
}

function setPeriod(periodId) {
  bytesState.period = periodId;
  reconcileSubPeriod();
  renderAllBytes();
}

async function handleDeleteActiveByte() {
  const id = bytesState.activeByteId;
  if (!id) return;
  const target = bytesState.bytes.find((b) => b.id === id);
  const confirmed = await showConfirm({
    title: "Delete History Byte",
    message: `Permanently delete "${target ? target.question : id}"?`,
    okLabel: "Delete",
    danger: true,
  });
  if (!confirmed) return;

  try {
    await deleteByteApi(id);
    bytesState.bytes = bytesState.bytes.filter((b) => b.id !== id);
    rebuildBytesIndexes();
    closeByte(els);
    renderAllBytes();
    showToast("History byte deleted.", "success");
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Could not delete byte.", "error");
  }
}

function bindEvents() {
  els.addBtn.addEventListener("click", () => openByteEditor(els));

  els.periodFilters.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-period]");
    if (!btn) return;
    setPeriod(btn.dataset.period);
  });

  els.subPeriodFilters.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-subperiod]");
    if (!btn) return;
    bytesState.subPeriod = btn.dataset.subperiod;
    renderAllBytes();
  });

  els.toggleSubPeriodsBtn.addEventListener("click", () => {
    bytesState.subPeriodsExpanded = !bytesState.subPeriodsExpanded;
    renderSubPeriodFilters(els);
  });

  els.themeFilters.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-theme]");
    if (!btn) return;
    bytesState.theme = btn.dataset.theme;
    renderAllBytes();
  });

  els.sortSelect.addEventListener("change", (e) => {
    bytesState.sortMode = e.target.value;
    renderBytesGrid(els);
  });

  els.searchInput.addEventListener("input", (e) => {
    bytesState.query = e.target.value;
    renderBytesGrid(els);
  });

  els.activeChips.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-remove-filter]");
    if (!btn) return;
    const kind = btn.dataset.removeFilter;
    if (kind === "period") bytesState.period = "all";
    if (kind === "subPeriod") bytesState.subPeriod = "all";
    if (kind === "theme") bytesState.theme = "all";
    if (kind === "query") {
      bytesState.query = "";
      els.searchInput.value = "";
    }
    renderAllBytes();
  });

  els.clearFiltersBtn.addEventListener("click", resetBytesFilters);
  els.emptyResetBtn.addEventListener("click", resetBytesFilters);

  els.randomBtn.addEventListener("click", () => {
    const pool = getFilteredBytes();
    const source = pool.length > 0 ? pool : bytesState.bytes;
    if (source.length === 0) return;
    const choice = source[Math.floor(Math.random() * source.length)];
    openByte(els, choice.id);
  });

  // Card clicks, quick edit & 3-pill pivots
  els.byteGrid.addEventListener("click", (e) => {
    const editBtn = e.target.closest("[data-edit-byte]");
    if (editBtn) {
      e.stopPropagation();
      openByteEditor(els, editBtn.dataset.editByte);
      return;
    }
    const periodBtn = e.target.closest("[data-card-period]");
    if (periodBtn) {
      e.stopPropagation();
      setPeriod(periodBtn.dataset.cardPeriod);
      return;
    }
    const subBtn = e.target.closest("[data-card-subperiod]");
    if (subBtn) {
      e.stopPropagation();
      bytesState.subPeriod = subBtn.dataset.cardSubperiod;
      renderAllBytes();
      return;
    }
    const themeBtn = e.target.closest("[data-card-theme]");
    if (themeBtn) {
      e.stopPropagation();
      bytesState.theme = themeBtn.dataset.cardTheme;
      renderAllBytes();
      return;
    }
    const card = e.target.closest("[data-byte-id]");
    if (card) {
      openByte(els, card.dataset.byteId);
    }
  });

  els.byteGrid.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const card = e.target.closest("[data-byte-id]");
    if (card && !e.target.closest("button")) {
      e.preventDefault();
      openByte(els, card.dataset.byteId);
    }
  });

  // Focus reader interactions
  els.readerClose.addEventListener("click", () => closeByte(els));
  els.readerBackdrop.addEventListener("click", (e) => {
    if (e.target === els.readerBackdrop) closeByte(els);
  });
  els.readerPrev.addEventListener("click", () => stepByte(els, -1));
  els.readerNext.addEventListener("click", () => stepByte(els, 1));
  els.readerCopyLink.addEventListener("click", () => copyShareLink(els));
  els.readerEdit.addEventListener("click", () => {
    const id = bytesState.activeByteId;
    if (!id) return;
    closeByte(els, true);
    openByteEditor(els, id);
  });
  els.readerDelete.addEventListener("click", handleDeleteActiveByte);

  els.readerTags.addEventListener("click", (e) => {
    const periodBtn = e.target.closest("[data-jump-period]");
    const subBtn = e.target.closest("[data-jump-subperiod]");
    const themeBtn = e.target.closest("[data-jump-theme]");
    if (!periodBtn && !subBtn && !themeBtn) return;

    resetBytesFilterState();
    els.searchInput.value = "";
    if (periodBtn) bytesState.period = periodBtn.dataset.jumpPeriod;
    if (subBtn) bytesState.subPeriod = subBtn.dataset.jumpSubperiod;
    if (themeBtn) bytesState.theme = themeBtn.dataset.jumpTheme;
    closeByte(els);
    renderAllBytes();
  });

  bindByteEditorEvents(els, () => {
    renderAllBytes();
  });
}

export async function initBytesModule() {
  els = queryElements();
  bindEvents();
  try {
    const payload = await fetchBytesPayload();
    initBytesStore(payload);
    renderAllBytes();
  } catch {
    renderBytesLoadError(els);
  }
}

export function openByteFromHash(byteId) {
  if (!els) return;
  if (bytesState.bytes.some((b) => b.id === byteId)) {
    openByte(els, byteId, false);
  }
}

export function closeBytesOverlays() {
  if (!els) return;
  closeByte(els, false);
  closeByteEditor(els);
}

export function handleBytesKeydown(e) {
  if (!els) return false;
  if (bytesState.editorOpen) {
    if (e.key === "Escape") {
      closeByteEditor(els);
      return true;
    }
    return true;
  }
  if (bytesState.activeByteId) {
    if (e.key === "Escape") closeByte(els);
    if (e.key === "ArrowLeft") stepByte(els, -1);
    if (e.key === "ArrowRight") stepByte(els, 1);
    return true;
  }
  return false;
}

export function focusBytesSearch() {
  if (els) els.searchInput.focus();
}
