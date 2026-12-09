/**
 * NoteMaker Sidebar Hierarchical Tag Tree:
 * drag-and-drop reordering & nesting (max depth 4), drop-to-root,
 * live ancestor-preserving tag search, and Tag Options modal (sub-tag, rename, delete, status color).
 */

import { el, showToast } from "../shared/dom.js";
import { iconSettings } from "../shared/icons.js";
import { showConfirm, showPrompt } from "../shared/modals.js";
import * as api from "./api.js";
import { nmState } from "./state.js";

const VALID_TAG_COLORS = new Set(["green", "blue", "purple", "amber", "red"]);

function isDescendant(parentTagId, candidateChildId) {
  let curr = nmState.tags.find((t) => t.id === candidateChildId);
  const visited = new Set();
  while (curr && curr.parent_id !== null && !visited.has(curr.id)) {
    visited.add(curr.id);
    if (curr.parent_id === parentTagId) return true;
    curr = nmState.tags.find((t) => t.id === curr.parent_id);
  }
  return false;
}

function clearDragClasses(els) {
  els.tagTree
    .querySelectorAll(".nm-mini-tree-item")
    .forEach((node) =>
      node.classList.remove("dragging", "drop-over", "drop-before", "drop-after")
    );
  els.tagRootDrop.classList.remove("is-over");
  els.tagRootDrop.hidden = true;
  els.tagTree.classList.remove("drop-over-root");
}

function buildTagBranch(tag, els, hooks) {
  const wrapper = el("div", "nm-mini-tree-branch");
  const item = el("div", "nm-mini-tree-item");
  if (tag.color && VALID_TAG_COLORS.has(tag.color)) {
    item.classList.add(`tag-color-${tag.color}`);
  }
  item.draggable = true;
  item.dataset.tagId = String(tag.id);

  item.addEventListener("dragstart", (e) => {
    e.stopPropagation();
    nmState.draggingTagId = tag.id;
    e.dataTransfer.setData("text/plain", String(tag.id));
    e.dataTransfer.effectAllowed = "move";
    item.classList.add("dragging");
    if (tag.parent_id !== null) {
      els.tagRootDrop.hidden = false;
    }
  });

  item.addEventListener("dragend", (e) => {
    e.stopPropagation();
    clearDragClasses(els);
    nmState.draggingTagId = null;
  });

  item.addEventListener("dragover", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (
      nmState.draggingTagId === null ||
      nmState.draggingTagId === tag.id ||
      isDescendant(nmState.draggingTagId, tag.id)
    ) {
      return;
    }
    const rect = item.getBoundingClientRect();
    const relY = e.clientY - rect.top;
    if (relY < rect.height * 0.28) {
      item.classList.add("drop-before");
      item.classList.remove("drop-over", "drop-after");
    } else if (relY > rect.height * 0.72) {
      item.classList.add("drop-after");
      item.classList.remove("drop-over", "drop-before");
    } else {
      item.classList.add("drop-over");
      item.classList.remove("drop-before", "drop-after");
    }
    e.dataTransfer.dropEffect = "move";
  });

  item.addEventListener("dragleave", (e) => {
    e.stopPropagation();
    item.classList.remove("drop-over", "drop-before", "drop-after");
  });

  item.addEventListener("drop", async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const draggingId = nmState.draggingTagId;
    const isBefore = item.classList.contains("drop-before");
    const isAfter = item.classList.contains("drop-after");
    clearDragClasses(els);
    nmState.draggingTagId = null;

    if (
      draggingId === null ||
      draggingId === tag.id ||
      isDescendant(draggingId, tag.id)
    ) {
      return;
    }

    const payload = isBefore
      ? { parent_id: tag.parent_id, target_sibling_id: tag.id, position: "before" }
      : isAfter
        ? { parent_id: tag.parent_id, target_sibling_id: tag.id, position: "after" }
        : { parent_id: tag.id };

    await moveTag(draggingId, payload, els, hooks);
  });

  const label = el("span", "nm-mini-tree-label", tag.name);
  label.title = `Jump to "${tag.name}" in Notes Tree`;
  label.addEventListener("click", (e) => {
    e.stopPropagation();
    hooks.onJumpToTag(tag.id);
  });

  const optBtn = el("button", "btn btn-ghost btn-icon btn-sm");
  optBtn.type = "button";
  optBtn.title = "Tag options";
  optBtn.setAttribute("aria-label", `Options for tag ${tag.name}`);
  optBtn.append(iconSettings(13));
  optBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    openTagOptionsModal(tag, els);
  });

  item.append(label, optBtn);
  wrapper.append(item);

  const children = nmState.tags.filter((t) => t.parent_id === tag.id);
  if (children.length > 0) {
    const childContainer = el("div", "nm-mini-tree-children");
    children.forEach((child) => {
      childContainer.append(buildTagBranch(child, els, hooks));
    });
    wrapper.append(childContainer);
  }

  return wrapper;
}

export function renderTagTree(els, hooks) {
  const rootTags = nmState.tags.filter((t) => t.parent_id === null);
  const listWrap = el("div", "nm-mini-tree-node");

  if (rootTags.length === 0) {
    listWrap.append(
      el("p", "nm-mini-tree-empty", "No tags yet. Click + Add Tag to build your hierarchy.")
    );
  } else {
    rootTags.forEach((tag) => {
      listWrap.append(buildTagBranch(tag, els, hooks));
    });
  }

  els.tagTree.replaceChildren(listWrap);
  applySidebarTagFilter(els);
}

export function applySidebarTagFilter(els) {
  const query = els.sidebarTagSearch.value.trim().toLowerCase();
  const branches = els.tagTree.querySelectorAll(".nm-mini-tree-branch");

  if (!query) {
    branches.forEach((b) => {
      b.hidden = false;
    });
    return;
  }

  branches.forEach((b) => {
    b.hidden = true;
  });

  branches.forEach((branch) => {
    const directItem = branch.firstElementChild;
    const label = directItem ? directItem.querySelector(".nm-mini-tree-label") : null;
    if (label && label.textContent.toLowerCase().includes(query)) {
      branch.hidden = false;
      let curr = branch.parentElement;
      while (curr && curr !== els.tagTree) {
        if (curr.classList.contains("nm-mini-tree-branch")) {
          curr.hidden = false;
        }
        curr = curr.parentElement;
      }
    }
  });
}

async function moveTag(tagId, payload, els, hooks) {
  try {
    await api.updateTag(tagId, payload);
    await api.fetchTags();
    renderTagTree(els, hooks);
    await hooks.onTagsMutated();
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Could not move tag.", "error");
  }
}

export async function promptCreateTag(parentId, els, hooks) {
  const name = await showPrompt({
    title: parentId ? "New Sub-Tag" : "New Tag",
    label: "Tag Name",
    placeholder: "e.g. Architecture, Trade Routes...",
    okLabel: "Create",
  });
  if (!name || !name.trim()) return;

  try {
    await api.createTag(name.trim(), parentId);
    await api.fetchTags();
    renderTagTree(els, hooks);
    await hooks.onTagsMutated();
    showToast("Tag created.", "success");
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Could not create tag.", "error");
  }
}

export function openTagOptionsModal(tag, els) {
  nmState.tagModalTagId = tag.id;
  els.tagModalTitle.textContent = `Tag: ${tag.name}`;

  const currentColor = tag.color || "";
  els.tagColorPalette.querySelectorAll("[data-tag-color]").forEach((btn) => {
    btn.classList.toggle("is-active", (btn.dataset.tagColor || "") === currentColor);
  });

  els.tagModalBackdrop.hidden = false;
  document.body.classList.add("modal-open");
}

export function closeTagOptionsModal(els) {
  if (nmState.tagModalTagId === null) return;
  nmState.tagModalTagId = null;
  els.tagModalBackdrop.hidden = true;
  document.body.classList.remove("modal-open");
}

export function bindTagEvents(els, hooks) {
  els.addRootTagBtn.addEventListener("click", () => promptCreateTag(null, els, hooks));

  els.sidebarTagSearch.addEventListener("input", () => applySidebarTagFilter(els));

  // Drop-to-root support
  els.tagRootDrop.addEventListener("dragover", (e) => {
    e.preventDefault();
    els.tagRootDrop.classList.add("is-over");
    e.dataTransfer.dropEffect = "move";
  });

  els.tagRootDrop.addEventListener("dragleave", () => {
    els.tagRootDrop.classList.remove("is-over");
  });

  els.tagRootDrop.addEventListener("drop", async (e) => {
    e.preventDefault();
    const draggingId = nmState.draggingTagId;
    clearDragClasses(els);
    nmState.draggingTagId = null;
    if (draggingId === null) return;
    await moveTag(draggingId, { parent_id: null }, els, hooks);
  });

  // Tag Options Modal events
  els.tagModalClose.addEventListener("click", () => closeTagOptionsModal(els));
  els.tagModalCancel.addEventListener("click", () => closeTagOptionsModal(els));
  els.tagModalBackdrop.addEventListener("click", (e) => {
    if (e.target === els.tagModalBackdrop) closeTagOptionsModal(els);
  });

  els.tagAddSubBtn.addEventListener("click", () => {
    const tagId = nmState.tagModalTagId;
    closeTagOptionsModal(els);
    if (tagId !== null) promptCreateTag(tagId, els, hooks);
  });

  els.tagRenameBtn.addEventListener("click", async () => {
    const tag = nmState.tags.find((t) => t.id === nmState.tagModalTagId);
    closeTagOptionsModal(els);
    if (!tag) return;
    const newName = await showPrompt({
      title: "Rename Tag",
      label: "Tag Name",
      defaultValue: tag.name,
      okLabel: "Rename",
    });
    if (!newName || !newName.trim() || newName.trim() === tag.name) return;
    try {
      await api.updateTag(tag.id, { name: newName.trim() });
      await api.fetchTags();
      renderTagTree(els, hooks);
      await hooks.onTagsMutated();
      showToast("Tag renamed.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not rename tag.", "error");
    }
  });

  els.tagDeleteBtn.addEventListener("click", async () => {
    const tag = nmState.tags.find((t) => t.id === nmState.tagModalTagId);
    closeTagOptionsModal(els);
    if (!tag) return;
    const confirmed = await showConfirm({
      title: "Delete Tag",
      message: `Delete "${tag.name}" and any nested sub-tags? Paragraphs remain intact.`,
      okLabel: "Delete",
      danger: true,
    });
    if (!confirmed) return;
    try {
      await api.deleteTag(tag.id);
      await Promise.all([api.fetchTags(), api.fetchParagraphs()]);
      renderTagTree(els, hooks);
      await hooks.onTagsMutated();
      showToast("Tag deleted.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not delete tag.", "error");
    }
  });

  els.tagColorPalette.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-tag-color]");
    if (!btn || nmState.tagModalTagId === null) return;
    const tagId = nmState.tagModalTagId;
    const color = btn.dataset.tagColor || null;
    closeTagOptionsModal(els);
    try {
      await api.updateTag(tagId, { color });
      await api.fetchTags();
      renderTagTree(els, hooks);
      await hooks.onTagsMutated();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not update tag color.", "error");
    }
  });
}
