/**
 * NoteMaker Paragraphs View & Chapter Import Modal:
 * progress bar, bookmark toggle/jump, searchable multi-select tag picker,
 * edit/reorder/delete paragraph actions, and .txt/.md file + paste chapter extraction.
 */

import { el, showToast } from "../shared/dom.js";
import {
  iconBookmark,
  iconChevronDown,
  iconChevronUp,
  iconEdit,
  iconMoreVertical,
  iconTag,
  iconTrash,
} from "../shared/icons.js";
import { showConfirm, showPrompt } from "../shared/modals.js";
import * as api from "./api.js";
import {
  getCurrentProject,
  getFilteredParagraphs,
  nmState,
} from "./state.js";

const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMPORT_EXT_RE = /\.(?:txt|md|markdown)$/i;

export function updateCompletionBar(els) {
  const total = nmState.paragraphs.length;
  if (total === 0) {
    els.completionBar.style.width = "0%";
    els.completionText.textContent = "0 / 0 tagged (0%)";
    els.completionText.classList.add("is-empty");
    return;
  }
  const tagged = nmState.paragraphs.filter((p) => p.tags && p.tags.length > 0).length;
  const pct = Math.round((tagged / total) * 100);
  els.completionBar.style.width = `${pct}%`;
  els.completionText.textContent = `${tagged} / ${total} tagged (${pct}%)`;
  els.completionText.classList.remove("is-empty");
}

export function updateBookmarkButton(els) {
  const proj = getCurrentProject();
  els.jumpBookmarkBtn.hidden = !(proj && proj.bookmarked_paragraph_id);
}

export function closeAllDropdowns() {
  document.querySelectorAll(".nm-dropdown-menu.is-open").forEach((menu) => {
    menu.classList.remove("is-open");
    const card = menu.closest(".nm-para-card");
    if (card) card.classList.remove("is-dropdown-open");
  });
  nmState.openDropdownParagraphId = null;
}

export function buildTagCheckboxMenu(para, onChangeTagIds) {
  const menu = el("div", "nm-dropdown-menu");

  const searchInput = el("input", "nm-dropdown-search");
  searchInput.type = "search";
  searchInput.placeholder = "Search tags...";
  searchInput.addEventListener("click", (e) => e.stopPropagation());
  searchInput.addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    menu.querySelectorAll(".nm-dropdown-item").forEach((row) => {
      row.hidden = !row.textContent.toLowerCase().includes(q);
    });
  });
  menu.append(searchInput);

  if (nmState.tags.length === 0) {
    menu.append(el("p", "nm-dropdown-empty", "Create tags in the sidebar first."));
    return { menu, searchInput };
  }

  const sortedTags = [...nmState.tags].sort((a, b) => b.id - a.id);
  sortedTags.forEach((tag) => {
    const label = el("label", "nm-dropdown-item");
    label.addEventListener("click", (e) => e.stopPropagation());

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = String(tag.id);
    checkbox.checked = (para.tags || []).some((t) => t.id === tag.id);
    checkbox.addEventListener("change", () => {
      const selected = Array.from(
        menu.querySelectorAll('input[type="checkbox"]:checked')
      ).map((cb) => Number(cb.value));
      onChangeTagIds(selected);
    });

    label.append(checkbox, el("span", "", tag.name));
    menu.append(label);
  });

  return { menu, searchInput };
}

function buildSettingsMenu(para, isBookmarked, callbacks) {
  const menu = el("div", "nm-dropdown-menu");

  const addAction = (iconEl, text, handler, danger = false) => {
    const btn = el(
      "button",
      `nm-dropdown-item${danger ? " nm-dropdown-item--danger" : ""}`
    );
    btn.type = "button";
    btn.append(iconEl, el("span", "", text));
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeAllDropdowns();
      handler();
    });
    menu.append(btn);
  };

  addAction(iconEdit(13), "Edit Paragraph", () => callbacks.onEdit(para));
  addAction(
    iconBookmark(13, isBookmarked),
    isBookmarked ? "Remove Bookmark" : "Bookmark Paragraph",
    () => callbacks.onToggleBookmark(isBookmarked ? null : para.id)
  );
  addAction(iconChevronUp(13), "Move Up", () => callbacks.onReorder(para.id, "up"));
  addAction(iconChevronDown(13), "Move Down", () => callbacks.onReorder(para.id, "down"));
  addAction(iconTrash(13), "Delete Paragraph", () => callbacks.onDelete(para.id), true);

  return menu;
}

export function renderParagraphs(els, hooks) {
  updateCompletionBar(els);
  updateBookmarkButton(els);

  const filtered = getFilteredParagraphs();
  const total = nmState.paragraphs.length;
  els.clearParasBtn.hidden = total === 0;

  if (total === 0) {
    els.paraCountLabel.textContent = "0 paragraphs";
    els.paragraphList.replaceChildren();
    els.paragraphsEmpty.hidden = false;
    els.paragraphsEmptyTitle.textContent = "No paragraphs imported yet";
    els.paragraphsEmptyDesc.textContent =
      "Import a chapter (.txt or .md) or paste text separated by blank lines to start assorting paragraphs.";
    els.paragraphsEmptyImportBtn.hidden = false;
    return;
  }

  els.paraCountLabel.textContent =
    filtered.length === total
      ? `${total} ${total === 1 ? "paragraph" : "paragraphs"}`
      : `Showing ${filtered.length} of ${total} paragraphs`;

  if (filtered.length === 0) {
    els.paragraphList.replaceChildren();
    els.paragraphsEmpty.hidden = false;
    els.paragraphsEmptyTitle.textContent = nmState.showOnlyUntagged
      ? "All paragraphs are tagged!"
      : "No matching paragraphs";
    els.paragraphsEmptyDesc.textContent = nmState.showOnlyUntagged
      ? "Switch off Untagged Only or view your structured Notes Tree."
      : "Try a different search keyword.";
    els.paragraphsEmptyImportBtn.hidden = true;
    return;
  }

  els.paragraphsEmpty.hidden = true;
  const proj = getCurrentProject();

  const callbacks = {
    onEdit: async (para) => {
      const updated = await showPrompt({
        title: "Edit Paragraph",
        label: "Paragraph Content",
        defaultValue: para.content,
        multiline: true,
        okLabel: "Save Changes",
      });
      if (!updated || !updated.trim() || updated.trim() === para.content) return;
      try {
        await api.updateParagraph(para.id, updated.trim());
        await api.fetchParagraphs();
        renderParagraphs(els, hooks);
        showToast("Paragraph updated.", "success");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Could not update paragraph.", "error");
      }
    },
    onToggleBookmark: async (bookmarkId) => {
      if (!nmState.currentProjectId) return;
      try {
        const updatedProj = await api.updateProject(nmState.currentProjectId, {
          bookmarked_paragraph_id: bookmarkId,
        });
        const idx = nmState.projects.findIndex((p) => p.id === nmState.currentProjectId);
        if (idx !== -1) {
          nmState.projects[idx] = { ...nmState.projects[idx], ...updatedProj };
        }
        renderParagraphs(els, hooks);
        showToast(bookmarkId ? "Bookmark set." : "Bookmark removed.");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Could not update bookmark.", "error");
      }
    },
    onReorder: async (paraId, direction) => {
      try {
        await api.reorderParagraph(paraId, direction);
        await api.fetchParagraphs();
        renderParagraphs(els, hooks);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Could not reorder paragraph.", "error");
      }
    },
    onDelete: async (paraId) => {
      const ok = await showConfirm({
        title: "Delete Paragraph",
        message: "Remove this paragraph from the chapter?",
        okLabel: "Delete",
        danger: true,
      });
      if (!ok) return;
      try {
        await api.deleteParagraph(paraId);
        await api.fetchParagraphs();
        renderParagraphs(els, hooks);
        showToast("Paragraph deleted.", "success");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Could not delete paragraph.", "error");
      }
    },
  };

  const nodes = filtered.map((para) => {
    const absoluteIdx = nmState.paragraphs.indexOf(para);
    const isTagged = Array.isArray(para.tags) && para.tags.length > 0;
    const isBookmarked = proj && proj.bookmarked_paragraph_id === para.id;
    const isDropdownOpen = nmState.openDropdownParagraphId === para.id;

    const card = el(
      "article",
      `nm-para-card${isTagged ? " is-tagged" : ""}${isDropdownOpen ? " is-dropdown-open" : ""}`
    );
    card.dataset.paragraphId = String(para.id);

    const top = el("div", "nm-para-top");
    const topLeft = el("div", "nm-para-top-left");
    topLeft.append(el("span", "nm-para-num", `#${absoluteIdx + 1}`));

    const tagsWrap = el("div", "nm-para-tags");
    (para.tags || []).forEach((t) => {
      tagsWrap.append(el("span", "nm-tag-pill", t.name));
    });
    topLeft.append(tagsWrap);

    const actions = el("div", "nm-para-actions");

    if (isBookmarked) {
      const bm = el("span", "nm-bookmark-indicator");
      bm.title = "Bookmarked paragraph";
      bm.append(iconBookmark(15, true));
      actions.append(bm);
    }

    // Tag Picker Dropdown
    const tagDropdown = el("div", "nm-dropdown");
    const { menu: tagMenu, searchInput } = buildTagCheckboxMenu(para, async (selectedIds) => {
      try {
        await api.applyParagraphTags(para.id, selectedIds);
        await api.fetchParagraphs();
        renderParagraphs(els, hooks);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Failed to apply tags.", "error");
      }
    });
    if (isDropdownOpen) {
      tagMenu.classList.add("is-open");
    }

    const tagBtn = el("button", "btn btn-icon btn-sm");
    tagBtn.type = "button";
    tagBtn.title = "Apply tags";
    tagBtn.setAttribute("aria-label", `Apply tags to paragraph ${absoluteIdx + 1}`);
    tagBtn.append(iconTag(13));
    tagBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = !tagMenu.classList.contains("is-open");
      closeAllDropdowns();
      if (willOpen) {
        tagMenu.classList.add("is-open");
        card.classList.add("is-dropdown-open");
        nmState.openDropdownParagraphId = para.id;
        searchInput.value = "";
        tagMenu.querySelectorAll(".nm-dropdown-item").forEach((r) => {
          r.hidden = false;
        });
        window.setTimeout(() => searchInput.focus(), 20);
      }
    });
    tagDropdown.append(tagBtn, tagMenu);

    // Settings Dropdown
    const settingsDropdown = el("div", "nm-dropdown");
    const settingsMenu = buildSettingsMenu(para, Boolean(isBookmarked), callbacks);
    const settingsBtn = el("button", "btn btn-icon btn-sm");
    settingsBtn.type = "button";
    settingsBtn.title = "Paragraph actions";
    settingsBtn.setAttribute("aria-label", `Actions for paragraph ${absoluteIdx + 1}`);
    settingsBtn.append(iconMoreVertical(13));
    settingsBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = !settingsMenu.classList.contains("is-open");
      closeAllDropdowns();
      if (willOpen) {
        settingsMenu.classList.add("is-open");
        card.classList.add("is-dropdown-open");
      }
    });
    settingsDropdown.append(settingsBtn, settingsMenu);

    actions.append(tagDropdown, settingsDropdown);
    top.append(topLeft, actions);

    const textEl = el("p", "nm-para-text", para.content);
    textEl.title = "Click to open in Focus View";
    textEl.addEventListener("click", () => hooks.onOpenFocus(absoluteIdx));

    card.append(top, textEl);
    return card;
  });

  els.paragraphList.replaceChildren(...nodes);
}

export async function promptAddParagraph(els, hooks) {
  const result = await showPrompt({
    title: "Add Paragraph",
    message: "Add a single paragraph to the current chapter.",
    label: "Paragraph Content",
    placeholder: "Enter paragraph text...",
    multiline: true,
    label2: "Insert at Position (optional, 1-indexed)",
    placeholder2: "Leave blank to append at end",
    okLabel: "Add Paragraph",
  });
  if (!result || !result.val1 || !result.val1.trim()) return;
  const rawPos = result.val2 ? result.val2.trim() : "";
  const index = rawPos ? Number(rawPos) : null;
  if (rawPos && (!Number.isInteger(index) || index < 1)) {
    showToast("Position must be a positive integer.", "error");
    return;
  }

  try {
    await api.createParagraph(result.val1.trim(), index);
    await api.fetchParagraphs();
    renderParagraphs(els, hooks);
    showToast("Paragraph added.", "success");
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Could not add paragraph.", "error");
  }
}

export async function confirmClearAllParagraphs(els, hooks) {
  const ok = await showConfirm({
    title: "Clear All Paragraphs",
    message:
      "Delete every paragraph in this chapter? Your tag hierarchy will be preserved.",
    okLabel: "Clear All",
    danger: true,
  });
  if (!ok) return;
  try {
    await api.deleteAllParagraphs();
    await api.fetchParagraphs();
    renderParagraphs(els, hooks);
    showToast("All paragraphs cleared.", "success");
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Could not clear paragraphs.", "error");
  }
}

/* --------------------------------------------------------------------------
   Chapter Import Modal (Upload .txt/.md OR Paste Text)
   -------------------------------------------------------------------------- */
export function openImportModal(els) {
  nmState.importModalOpen = true;
  els.importFileInput.value = "";
  els.importFileName.textContent = "";
  els.importTextarea.value = "";
  els.importError.textContent = "";
  els.importError.hidden = true;
  els.importBackdrop.hidden = false;
  document.body.classList.add("modal-open");
  els.importTextarea.focus();
}

export function closeImportModal(els) {
  if (!nmState.importModalOpen) return;
  nmState.importModalOpen = false;
  els.importBackdrop.hidden = true;
  document.body.classList.remove("modal-open");
}

function setImportError(els, message) {
  els.importError.textContent = message || "";
  els.importError.hidden = !message;
}

export function bindImportModalEvents(els, hooks) {
  els.importBtn.addEventListener("click", () => openImportModal(els));
  els.paragraphsEmptyImportBtn.addEventListener("click", () => openImportModal(els));
  els.importClose.addEventListener("click", () => closeImportModal(els));
  els.importCancel.addEventListener("click", () => closeImportModal(els));
  els.importBackdrop.addEventListener("click", (e) => {
    if (e.target === els.importBackdrop) closeImportModal(els);
  });

  els.importFileInput.addEventListener("change", () => {
    const file = els.importFileInput.files?.[0];
    if (!file) return;
    setImportError(els, "");

    if (!ALLOWED_IMPORT_EXT_RE.test(file.name)) {
      setImportError(els, "Please select a .txt or .md text file.");
      els.importFileInput.value = "";
      return;
    }
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setImportError(els, "File exceeds the 2 MB import limit.");
      els.importFileInput.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      els.importTextarea.value = String(ev.target?.result || "");
      els.importFileName.textContent = `Loaded: ${file.name}`;
    };
    reader.onerror = () => {
      setImportError(els, "Could not read selected file.");
    };
    reader.readAsText(file);
  });

  const submitImport = async () => {
    const content = els.importTextarea.value.trim();
    if (!content) {
      setImportError(els, "Choose a chapter file or paste chapter text first.");
      els.importTextarea.focus();
      return;
    }
    els.importSubmit.disabled = true;
    setImportError(els, "");
    try {
      const res = await api.extractChapterContent(content);
      closeImportModal(els);
      await api.fetchParagraphs();
      renderParagraphs(els, hooks);
      showToast(res.message || "Paragraphs imported.", "success");
    } catch (err) {
      setImportError(
        els,
        err instanceof Error ? err.message : "Failed to extract paragraphs."
      );
    } finally {
      els.importSubmit.disabled = false;
    }
  };

  els.importSubmit.addEventListener("click", submitImport);
  els.importDialog.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      submitImport();
    }
  });
}
