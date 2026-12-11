/**
 * NoteMaker workspace orchestrator.
 * Coordinates Explorer <-> Chapter Workspace, Paragraphs/Notes/Focus switching,
 * Sidebar tag tree, Chapter import, and bookmark navigation.
 */

import { showToast } from "../shared/dom.js";
import * as api from "./api.js";
import {
  promptCreateFolder,
  promptCreateProject,
  renderExplorer,
  renderExplorerStats,
} from "./explorer.js";
import {
  bindFocusEvents,
  closeFocusView,
  openFocusView,
  renderFocusParagraph,
  stepFocusParagraph,
} from "./focus.js";
import {
  exportNotesToMarkdown,
  highlightTagInNotesTree,
  renderIdeasPanel,
  renderNotesTree,
  toggleAllTreeNodes,
} from "./notesTree.js";
import {
  bindImportModalEvents,
  closeAllDropdowns,
  closeImportModal,
  confirmClearAllParagraphs,
  promptAddParagraph,
  renderParagraphs,
  updateBookmarkButton,
} from "./paragraphs.js";
import { getCurrentProject, nmState } from "./state.js";
import {
  bindTagEvents,
  closeTagOptionsModal,
  renderTagTree,
} from "./tags.js";

let els = null;

function queryElements() {
  return {
    tabCount: document.getElementById("tab-notemaker-count"),
    searchInput: document.getElementById("nm-search-input"),

    explorerView: document.getElementById("nm-explorer-view"),
    explorerStats: document.getElementById("nm-explorer-stats"),
    breadcrumbs: document.getElementById("nm-breadcrumbs"),
    newFolderBtn: document.getElementById("nm-btn-new-folder"),
    newProjectBtn: document.getElementById("nm-btn-new-project"),
    foldersSection: document.getElementById("nm-folders-section"),
    foldersGrid: document.getElementById("nm-folders-grid"),
    projectsSection: document.getElementById("nm-projects-section"),
    projectsTbody: document.getElementById("nm-projects-tbody"),
    explorerEmpty: document.getElementById("nm-explorer-empty"),
    explorerEmptyTitle: document.getElementById("nm-explorer-empty-title"),
    explorerEmptyDesc: document.getElementById("nm-explorer-empty-desc"),
    explorerEmptyBtn: document.getElementById("nm-explorer-empty-btn"),

    workspaceView: document.getElementById("nm-workspace-view"),
    backBtn: document.getElementById("nm-btn-back"),
    projectTitle: document.getElementById("nm-project-title"),
    toggleParagraphsBtn: document.getElementById("nm-toggle-paragraphs"),
    toggleNotesBtn: document.getElementById("nm-toggle-notes"),
    toggleUntaggedBtn: document.getElementById("nm-toggle-untagged"),
    jumpBookmarkBtn: document.getElementById("nm-btn-jump-bookmark"),
    completionBar: document.getElementById("nm-completion-bar"),
    completionText: document.getElementById("nm-completion-text"),
    importBtn: document.getElementById("nm-btn-import"),
    addParaBtn: document.getElementById("nm-btn-add-para"),

    addRootTagBtn: document.getElementById("nm-btn-add-root-tag"),
    sidebarTagSearch: document.getElementById("nm-sidebar-tag-search"),
    tagRootDrop: document.getElementById("nm-tag-root-drop"),
    tagTree: document.getElementById("nm-tag-tree"),

    viewFocus: document.getElementById("nm-view-focus"),
    focusPrevBtn: document.getElementById("nm-focus-prev"),
    focusPos: document.getElementById("nm-focus-pos"),
    focusNextBtn: document.getElementById("nm-focus-next"),
    focusTags: document.getElementById("nm-focus-tags"),
    focusTagDropdown: document.getElementById("nm-focus-tag-dropdown"),
    focusTagBtn: document.getElementById("nm-focus-tag-btn"),
    focusTagMenu: document.getElementById("nm-focus-tag-menu"),
    focusCloseBtn: document.getElementById("nm-focus-close"),
    focusText: document.getElementById("nm-focus-text"),

    viewParagraphs: document.getElementById("nm-view-paragraphs"),
    paraCountLabel: document.getElementById("nm-para-count-label"),
    clearParasBtn: document.getElementById("nm-btn-clear-paras"),
    paragraphList: document.getElementById("nm-paragraph-list"),
    paragraphsEmpty: document.getElementById("nm-paragraphs-empty"),
    paragraphsEmptyTitle: document.getElementById("nm-paragraphs-empty-title"),
    paragraphsEmptyDesc: document.getElementById("nm-paragraphs-empty-desc"),
    paragraphsEmptyImportBtn: document.getElementById("nm-paragraphs-empty-import-btn"),

    viewNotes: document.getElementById("nm-view-notes"),
    ideasCard: document.getElementById("nm-ideas-card"),
    ideasCount: document.getElementById("nm-ideas-count"),
    ideasToggleBtn: document.getElementById("nm-ideas-toggle-btn"),
    ideasBody: document.getElementById("nm-ideas-body"),
    ideasEmpty: document.getElementById("nm-ideas-empty"),
    ideasList: document.getElementById("nm-ideas-list"),
    exportMdBtn: document.getElementById("nm-btn-export-md"),
    expandAllBtn: document.getElementById("nm-btn-expand-all"),
    collapseAllBtn: document.getElementById("nm-btn-collapse-all"),
    notesTree: document.getElementById("nm-notes-tree"),

    tagModalBackdrop: document.getElementById("nm-tag-modal-backdrop"),
    tagModalDialog: document.getElementById("nm-tag-modal-dialog"),
    tagModalTitle: document.getElementById("nm-tag-modal-title"),
    tagModalClose: document.getElementById("nm-tag-modal-close"),
    tagAddSubBtn: document.getElementById("nm-tag-add-sub"),
    tagRenameBtn: document.getElementById("nm-tag-rename"),
    tagDeleteBtn: document.getElementById("nm-tag-delete"),
    tagColorPalette: document.getElementById("nm-tag-color-palette"),
    tagModalCancel: document.getElementById("nm-tag-modal-cancel"),

    importBackdrop: document.getElementById("nm-import-backdrop"),
    importDialog: document.getElementById("nm-import-dialog"),
    importClose: document.getElementById("nm-import-close"),
    importFileInput: document.getElementById("nm-import-file-input"),
    importFileName: document.getElementById("nm-import-file-name"),
    importTextarea: document.getElementById("nm-import-textarea"),
    importError: document.getElementById("nm-import-error"),
    importCancel: document.getElementById("nm-import-cancel"),
    importSubmit: document.getElementById("nm-import-submit"),
  };
}

function getParagraphHooks() {
  return {
    onOpenFocus: (index) => openFocusView(index, els, switchWorkspaceView),
  };
}

function getNotesTreeCallbacks() {
  return {
    onOpenFocus: (idx) => openFocusView(idx, els, switchWorkspaceView),
    onIdeasChanged: async () => {
      await api.fetchIdeas();
      renderNotesTree(nmState.notesTree, els, getNotesTreeCallbacks());
    },
  };
}

function getTagHooks() {
  return {
    onJumpToTag: async (tagId) => {
      await switchWorkspaceView("notes");
      highlightTagInNotesTree(tagId);
    },
    onTagsMutated: async () => {
      if (nmState.activeView === "paragraphs") {
        renderParagraphs(els, getParagraphHooks());
      } else if (nmState.activeView === "focus") {
        renderFocusParagraph(els);
      } else if (nmState.activeView === "notes") {
        const [tree] = await Promise.all([api.fetchNotesTree(), api.fetchIdeas()]);
        renderNotesTree(tree, els, getNotesTreeCallbacks());
      }
    },
  };
}

async function switchWorkspaceView(view) {
  closeAllDropdowns();
  nmState.activeView = view;

  els.viewParagraphs.hidden = view !== "paragraphs";
  els.viewNotes.hidden = view !== "notes";
  els.viewFocus.hidden = view !== "focus";

  els.toggleParagraphsBtn.classList.toggle("is-active", view === "paragraphs");
  els.toggleNotesBtn.classList.toggle("is-active", view === "notes");
  els.toggleUntaggedBtn.hidden = view !== "paragraphs";

  if (view === "paragraphs") {
    nmState.previousView = "paragraphs";
    await api.fetchParagraphs();
    renderParagraphs(els, getParagraphHooks());
  } else if (view === "notes") {
    nmState.previousView = "notes";
    const [tree] = await Promise.all([api.fetchNotesTree(), api.fetchIdeas()]);
    renderNotesTree(tree, els, getNotesTreeCallbacks());
  }

  try {
    localStorage.setItem("ourstory_nm_view", view);
  } catch {
    // Ignore storage unavailability
  }
}

async function openProject(projectId, initialView = "paragraphs") {
  nmState.currentProjectId = projectId;
  nmState.ideas = [];
  nmState.notesTree = [];
  nmState.ideasCollapsed = false;
  nmState.searchQuery = "";
  nmState.showOnlyUntagged = false;
  els.searchInput.value = "";
  els.searchInput.placeholder = "Search paragraphs & tags...";
  els.toggleUntaggedBtn.classList.remove("is-active");
  els.sidebarTagSearch.value = "";

  try {
    localStorage.setItem("ourstory_nm_project", String(projectId));
  } catch {
    // Ignore
  }

  await Promise.all([api.fetchTags(), api.fetchParagraphs()]);
  const project = getCurrentProject();
  els.projectTitle.textContent = project ? project.name : "Chapter";
  updateBookmarkButton(els);

  els.explorerView.hidden = true;
  els.workspaceView.hidden = false;

  renderTagTree(els, getTagHooks());
  await switchWorkspaceView(initialView);
}

export async function showExplorerHome(resetFolder = false) {
  if (!els) return;
  closeAllDropdowns();
  closeTagOptionsModal(els);
  closeImportModal(els);

  nmState.currentProjectId = null;
  nmState.currentFocusIndex = null;
  nmState.searchQuery = "";
  if (resetFolder) nmState.currentFolderId = null;

  els.searchInput.value = "";
  els.searchInput.placeholder = "Search chapters & folders...";
  els.workspaceView.hidden = true;
  els.explorerView.hidden = false;

  try {
    localStorage.removeItem("ourstory_nm_project");
  } catch {
    // Ignore
  }

  await Promise.all([api.fetchFolders(), api.fetchProjects()]);
  renderExplorer(els, openProject);
}

async function jumpToBookmark() {
  const proj = getCurrentProject();
  if (!proj || !proj.bookmarked_paragraph_id) return;

  if (nmState.activeView !== "paragraphs") {
    await switchWorkspaceView("paragraphs");
  }
  if (nmState.showOnlyUntagged) {
    nmState.showOnlyUntagged = false;
    els.toggleUntaggedBtn.classList.remove("is-active");
    renderParagraphs(els, getParagraphHooks());
  }

  const card = els.paragraphList.querySelector(
    `.nm-para-card[data-paragraph-id="${proj.bookmarked_paragraph_id}"]`
  );
  if (!card) return;

  card.scrollIntoView({ behavior: "smooth", block: "center" });
  card.classList.add("is-bookmark-pulse");
  window.setTimeout(() => card.classList.remove("is-bookmark-pulse"), 2000);
}

function bindEvents() {
  els.newFolderBtn.addEventListener("click", () =>
    promptCreateFolder(els, openProject)
  );
  els.newProjectBtn.addEventListener("click", () =>
    promptCreateProject(els, openProject)
  );

  els.explorerEmptyBtn.addEventListener("click", () => {
    if (els.explorerEmptyBtn.dataset.emptyMode === "clear") {
      nmState.searchQuery = "";
      els.searchInput.value = "";
      renderExplorer(els, openProject);
    } else {
      promptCreateProject(els, openProject);
    }
  });

  els.backBtn.addEventListener("click", () => showExplorerHome(false));
  els.toggleParagraphsBtn.addEventListener("click", () =>
    switchWorkspaceView("paragraphs")
  );
  els.toggleNotesBtn.addEventListener("click", () => switchWorkspaceView("notes"));

  els.toggleUntaggedBtn.addEventListener("click", () => {
    nmState.showOnlyUntagged = !nmState.showOnlyUntagged;
    els.toggleUntaggedBtn.classList.toggle("is-active", nmState.showOnlyUntagged);
    renderParagraphs(els, getParagraphHooks());
  });

  els.jumpBookmarkBtn.addEventListener("click", jumpToBookmark);
  els.addParaBtn.addEventListener("click", () =>
    promptAddParagraph(els, getParagraphHooks())
  );
  els.clearParasBtn.addEventListener("click", () =>
    confirmClearAllParagraphs(els, getParagraphHooks())
  );

  els.exportMdBtn.addEventListener("click", exportNotesToMarkdown);
  els.expandAllBtn.addEventListener("click", () => toggleAllTreeNodes(els, false));
  els.collapseAllBtn.addEventListener("click", () => toggleAllTreeNodes(els, true));
  els.ideasToggleBtn.addEventListener("click", () => {
    nmState.ideasCollapsed = !nmState.ideasCollapsed;
    renderIdeasPanel(els, getNotesTreeCallbacks().onIdeasChanged);
  });

  els.searchInput.addEventListener("input", (e) => {
    nmState.searchQuery = e.target.value;
    if (nmState.currentProjectId === null) {
      renderExplorer(els, openProject);
    } else if (nmState.activeView === "paragraphs") {
      renderParagraphs(els, getParagraphHooks());
    }
  });

  // Close open dropdown menus when clicking outside
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".nm-dropdown")) {
      closeAllDropdowns();
    }
  });

  bindTagEvents(els, getTagHooks());
  bindFocusEvents(els, switchWorkspaceView);
  bindImportModalEvents(els, getParagraphHooks());
}

export async function initNoteMakerModule() {
  els = queryElements();
  bindEvents();

  try {
    await Promise.all([api.fetchFolders(), api.fetchProjects()]);
    renderExplorer(els, openProject);

    const savedProjectId = Number(localStorage.getItem("ourstory_nm_project") || "");
    const savedView = localStorage.getItem("ourstory_nm_view") || "paragraphs";
    if (savedProjectId && nmState.projects.some((p) => p.id === savedProjectId)) {
      if (savedView === "focus") {
        await openProject(savedProjectId, "paragraphs");
        const savedIdx = Number(localStorage.getItem("ourstory_nm_focus_index") || "0");
        if (nmState.paragraphs.length > 0 && savedIdx >= 0 && savedIdx < nmState.paragraphs.length) {
          openFocusView(savedIdx, els, switchWorkspaceView);
        }
      } else {
        await openProject(
          savedProjectId,
          savedView === "notes" ? "notes" : "paragraphs"
        );
      }
    }
  } catch (err) {
    renderExplorerStats(els);
    showToast(
      err instanceof Error ? err.message : "Could not load NoteMaker workspace.",
      "error"
    );
  }
}

export function closeNoteMakerOverlays() {
  if (!els) return;
  closeAllDropdowns();
  closeTagOptionsModal(els);
  closeImportModal(els);
}

export function handleNoteMakerKeydown(e) {
  if (!els) return false;
  if (nmState.tagModalTagId !== null) {
    if (e.key === "Escape") closeTagOptionsModal(els);
    return true;
  }
  if (nmState.importModalOpen) {
    if (e.key === "Escape") closeImportModal(els);
    return true;
  }
  if (nmState.currentProjectId !== null && nmState.activeView === "focus") {
    const active = document.activeElement;
    const isTyping =
      active instanceof HTMLInputElement ||
      active instanceof HTMLTextAreaElement ||
      active instanceof HTMLSelectElement;
    if (e.key === "Escape") {
      closeFocusView(els, switchWorkspaceView);
      return true;
    }
    if (!isTyping && e.key === "ArrowLeft") {
      e.preventDefault();
      stepFocusParagraph(-1, els);
      return true;
    }
    if (!isTyping && e.key === "ArrowRight") {
      e.preventDefault();
      stepFocusParagraph(1, els);
      return true;
    }
  }
  return false;
}

export function focusNoteMakerSearch() {
  if (els) els.searchInput.focus();
}
