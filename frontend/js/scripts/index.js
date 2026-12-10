/**
 * Video Scripts feature orchestrator.
 * Wires Library view, Script Writing Studio, batch .md import, and shell hooks.
 */

import { showToast } from "../shared/dom.js";
import { fetchScripts } from "./api.js";
import {
  bindScriptEditorEvents,
  closeScriptStudio,
  createNewScriptAndOpen,
  deleteScriptById,
  importScriptFiles,
  openScriptStudio,
  saveActiveScript,
} from "./editor.js";
import {
  copyScriptText,
  exportScriptAsMarkdown,
  renderScriptsLibrary,
} from "./library.js";
import { resetScriptsFilterState, scriptsState } from "./state.js";

let els = null;

function queryElements() {
  return {
    tabCount: document.getElementById("tab-scripts-count"),
    searchInput: document.getElementById("scripts-search-input"),
    importFileInput: document.getElementById("scripts-import-file"),
    importBtn: document.getElementById("scripts-import-btn"),
    addBtn: document.getElementById("scripts-add-btn"),

    libraryView: document.getElementById("scripts-library-view"),
    heroStats: document.getElementById("scripts-hero-stats"),
    periodSummary: document.getElementById("scripts-period-summary"),
    periodFilters: document.getElementById("scripts-period-filters"),
    statusFilters: document.getElementById("scripts-status-filters"),
    seriesSelect: document.getElementById("scripts-series-select"),
    sortSelect: document.getElementById("scripts-sort-select"),
    layoutCardsBtn: document.getElementById("scripts-layout-cards"),
    layoutListBtn: document.getElementById("scripts-layout-list"),
    resultsCount: document.getElementById("scripts-results-count"),
    activeChips: document.getElementById("scripts-active-chips"),
    clearFiltersBtn: document.getElementById("scripts-clear-filters-btn"),
    listContainer: document.getElementById("scripts-list-container"),
    emptyState: document.getElementById("scripts-empty-state"),
    emptyTitle: document.getElementById("scripts-empty-title"),
    emptyDesc: document.getElementById("scripts-empty-desc"),
    emptyBtn: document.getElementById("scripts-empty-btn"),

    editorView: document.getElementById("scripts-editor-view"),
    studioBanner: document.getElementById("script-studio-banner"),
    backBtn: document.getElementById("script-btn-back"),
    titleInput: document.getElementById("script-title-input"),
    saveStatus: document.getElementById("script-save-status"),
    modeWriteBtn: document.getElementById("script-mode-write"),
    modeSplitBtn: document.getElementById("script-mode-split"),
    modePreviewBtn: document.getElementById("script-mode-preview"),
    copyBtn: document.getElementById("script-btn-copy"),
    exportBtn: document.getElementById("script-btn-export"),
    duplicateBtn: document.getElementById("script-btn-duplicate"),
    deleteBtn: document.getElementById("script-btn-delete"),
    saveBtn: document.getElementById("script-btn-save"),

    episodeInput: document.getElementById("script-episode-input"),
    periodSelect: document.getElementById("script-period-select"),
    seriesInput: document.getElementById("script-series-input"),
    seriesDatalist: document.getElementById("script-series-datalist"),
    statusSelect: document.getElementById("script-status-select"),
    datespanInput: document.getElementById("script-datespan-input"),
    liveMetrics: document.getElementById("script-live-metrics"),
    summaryInput: document.getElementById("script-summary-input"),

    editorToolbar: document.getElementById("script-editor-toolbar"),
    sectionChips: document.getElementById("script-section-chips"),
    panes: document.getElementById("script-panes"),
    writePane: document.getElementById("script-write-pane"),
    contentInput: document.getElementById("script-content-input"),
    previewPane: document.getElementById("script-preview-pane"),
    previewBody: document.getElementById("script-preview-body"),
  };
}

function refreshLibrary() {
  if (els) renderScriptsLibrary(els);
}

function resetFilters() {
  resetScriptsFilterState();
  if (els) els.searchInput.value = "";
  refreshLibrary();
}

function setLayoutMode(mode) {
  scriptsState.layoutMode = mode === "list" ? "list" : "cards";
  try {
    localStorage.setItem("ourstory_scripts_layout", scriptsState.layoutMode);
  } catch {
    // Ignore storage restrictions
  }
  refreshLibrary();
}

function bindEvents() {
  els.addBtn.addEventListener("click", () =>
    createNewScriptAndOpen(els, refreshLibrary)
  );

  els.importBtn.addEventListener("click", () => {
    els.importFileInput.value = "";
    els.importFileInput.click();
  });

  els.importFileInput.addEventListener("change", () => {
    importScriptFiles(els.importFileInput.files, els, refreshLibrary);
  });

  els.searchInput.addEventListener("input", (e) => {
    scriptsState.query = e.target.value;
    if (scriptsState.activeScriptId !== null && !scriptsState.isDirty) {
      closeScriptStudio(els, refreshLibrary, true);
      return;
    }
    refreshLibrary();
  });

  els.periodFilters.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-script-period]");
    if (!btn) return;
    scriptsState.period = btn.dataset.scriptPeriod;
    refreshLibrary();
  });

  els.statusFilters.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-script-status]");
    if (!btn) return;
    scriptsState.status = btn.dataset.scriptStatus;
    refreshLibrary();
  });

  els.seriesSelect.addEventListener("change", (e) => {
    scriptsState.series = e.target.value;
    refreshLibrary();
  });

  els.sortSelect.addEventListener("change", (e) => {
    scriptsState.sortMode = e.target.value;
    refreshLibrary();
  });

  els.layoutCardsBtn.addEventListener("click", () => setLayoutMode("cards"));
  els.layoutListBtn.addEventListener("click", () => setLayoutMode("list"));

  els.activeChips.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-remove-script-filter]");
    if (!btn) return;
    const kind = btn.dataset.removeScriptFilter;
    if (kind === "period") scriptsState.period = "all";
    if (kind === "status") scriptsState.status = "all";
    if (kind === "series") scriptsState.series = "all";
    if (kind === "query") {
      scriptsState.query = "";
      els.searchInput.value = "";
    }
    refreshLibrary();
  });

  els.clearFiltersBtn.addEventListener("click", resetFilters);

  els.emptyBtn.addEventListener("click", () => {
    if (els.emptyBtn.dataset.emptyMode === "reset") {
      resetFilters();
    } else {
      createNewScriptAndOpen(els, refreshLibrary);
    }
  });

  // Delegated card / list clicks, per-period add button & quick actions
  els.listContainer.addEventListener("click", (e) => {
    const addPeriodBtn = e.target.closest("[data-add-period-script]");
    if (addPeriodBtn) {
      e.stopPropagation();
      createNewScriptAndOpen(els, refreshLibrary, addPeriodBtn.dataset.addPeriodScript);
      return;
    }

    const copyBtn = e.target.closest("[data-copy-script]");
    if (copyBtn) {
      e.stopPropagation();
      const s = scriptsState.scripts.find(
        (item) => item.id === Number(copyBtn.dataset.copyScript)
      );
      if (s) copyScriptText(s);
      return;
    }

    const expBtn = e.target.closest("[data-export-script]");
    if (expBtn) {
      e.stopPropagation();
      const s = scriptsState.scripts.find(
        (item) => item.id === Number(expBtn.dataset.exportScript)
      );
      if (s) exportScriptAsMarkdown(s);
      return;
    }

    const delBtn = e.target.closest("[data-delete-script]");
    if (delBtn) {
      e.stopPropagation();
      deleteScriptById(Number(delBtn.dataset.deleteScript), els, refreshLibrary);
      return;
    }

    const openTarget = e.target.closest("[data-open-script]");
    if (openTarget) {
      openScriptStudio(els, Number(openTarget.dataset.openScript), true);
    }
  });

  els.listContainer.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const card = e.target.closest("[data-open-script]");
    if (card && !e.target.closest("button")) {
      e.preventDefault();
      openScriptStudio(els, Number(card.dataset.openScript), true);
    }
  });

  bindScriptEditorEvents(els, { onLibraryRefresh: refreshLibrary });
}

export async function initScriptsModule() {
  els = queryElements();
  try {
    const savedLayout = localStorage.getItem("ourstory_scripts_layout");
    if (savedLayout === "list" || savedLayout === "cards") {
      scriptsState.layoutMode = savedLayout;
    }
  } catch {
    // Ignore storage restrictions
  }

  bindEvents();
  try {
    scriptsState.scripts = await fetchScripts();
    refreshLibrary();
  } catch (err) {
    showToast(
      err instanceof Error ? err.message : "Could not load video scripts.",
      "error"
    );
  }
}

export function openScriptFromHash(scriptId) {
  if (!els) return;
  const numId = Number(scriptId);
  if (Number.isInteger(numId) && scriptsState.scripts.some((s) => s.id === numId)) {
    openScriptStudio(els, numId, false);
  }
}

export function showScriptsLibrary(reset = false) {
  if (!els) return;
  if (scriptsState.activeScriptId !== null) {
    closeScriptStudio(els, () => {
      if (reset) resetFilters();
      else refreshLibrary();
    }, true);
    return;
  }
  if (reset) resetFilters();
}

export function handleScriptsKeydown(e) {
  if (!els || scriptsState.activeScriptId === null) return false;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    saveActiveScript(els, refreshLibrary);
    return true;
  }
  return false;
}

export function focusScriptsSearch() {
  if (els) els.searchInput.focus();
}
