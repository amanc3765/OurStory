/**
 * NoteMaker Explorer View: hero stats, nested folder breadcrumbs,
 * folders grid, and chapters table with progress indicators.
 */

import { el, showToast } from "../shared/dom.js";
import {
  iconEdit,
  iconFolder,
  iconFolderInput,
  iconTrash,
} from "../shared/icons.js";
import {
  showConfirm,
  showPrompt,
  showSelectModal,
} from "../shared/modals.js";
import * as api from "./api.js";
import { nmState } from "./state.js";

function formatProjectDate(rawDate) {
  if (!rawDate) return "";
  const iso = rawDate.includes("T") ? rawDate : `${rawDate.replace(" ", "T")}Z`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return rawDate;
  return parsed.toLocaleDateString("en-IN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function getFolderOptions(folders, parentId = null, depth = 0, excludeIds = new Set()) {
  const options = [];
  const children = folders.filter(
    (f) => f.parent_id === parentId && !excludeIds.has(f.id)
  );
  for (const folder of children) {
    options.push({
      id: folder.id,
      name: `${"\u00a0\u00a0\u00a0\u00a0".repeat(depth)}${folder.name}`,
    });
    options.push(...getFolderOptions(folders, folder.id, depth + 1, excludeIds));
  }
  return options;
}

function collectFolderDescendants(folderId) {
  const set = new Set([folderId]);
  const walk = (pid) => {
    for (const f of nmState.folders) {
      if (f.parent_id === pid && !set.has(f.id)) {
        set.add(f.id);
        walk(f.id);
      }
    }
  };
  walk(folderId);
  return set;
}

export function renderExplorerStats(els) {
  const totalFolders = nmState.folders.length;
  const totalChapters = nmState.projects.length;
  const totalParagraphs = nmState.projects.reduce(
    (sum, p) => sum + (Number(p.paragraph_count) || 0),
    0
  );
  const totalTagged = nmState.projects.reduce(
    (sum, p) => sum + (Number(p.tagged_count) || 0),
    0
  );
  const pct =
    totalParagraphs > 0 ? Math.round((totalTagged / totalParagraphs) * 100) : 0;

  const stats = [
    { value: totalChapters, label: "Chapters" },
    { value: totalFolders, label: "Folders" },
    { value: totalParagraphs, label: "Paragraphs" },
    { value: `${pct}%`, label: "Assorted" },
  ];

  els.explorerStats.replaceChildren(
    ...stats.map(({ value, label }) => {
      const wrap = el("div", "stat-item");
      wrap.append(el("span", "stat-value", value), el("span", "stat-label", label));
      return wrap;
    })
  );
  els.tabCount.textContent = String(totalChapters);
}

function renderBreadcrumbs(els, onNavigate) {
  const path = [];
  let currId = nmState.currentFolderId;
  const seen = new Set();
  while (currId !== null && !seen.has(currId)) {
    seen.add(currId);
    const folder = nmState.folders.find((f) => f.id === currId);
    if (!folder) break;
    path.unshift(folder);
    currId = folder.parent_id;
  }
  path.unshift({ id: null, name: "Home" });

  const nodes = [];
  path.forEach((segment, idx) => {
    if (idx > 0) {
      nodes.push(el("span", "nm-crumb-sep", "/"));
    }
    const isLast = idx === path.length - 1;
    if (isLast) {
      nodes.push(el("span", "nm-crumb-current", segment.name));
    } else {
      const btn = el("button", "nm-crumb-item", segment.name);
      btn.type = "button";
      btn.addEventListener("click", () => {
        nmState.currentFolderId = segment.id;
        onNavigate();
      });
      nodes.push(btn);
    }
  });

  els.breadcrumbs.replaceChildren(...nodes);
}

function buildFolderCard(folder, callbacks) {
  const card = el("div", "nm-folder-card");
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", `Open folder ${folder.name}`);

  const iconWrap = el("span", "nm-folder-icon");
  iconWrap.append(iconFolder(24));

  const nameDiv = el("div", "nm-folder-name", folder.name);

  const actions = el("div", "nm-folder-actions");

  const renameBtn = el("button", "btn btn-ghost btn-icon btn-sm");
  renameBtn.type = "button";
  renameBtn.title = "Rename folder";
  renameBtn.setAttribute("aria-label", `Rename folder ${folder.name}`);
  renameBtn.append(iconEdit(13));
  renameBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    callbacks.onRenameFolder(folder);
  });

  const moveBtn = el("button", "btn btn-ghost btn-icon btn-sm");
  moveBtn.type = "button";
  moveBtn.title = "Move folder";
  moveBtn.setAttribute("aria-label", `Move folder ${folder.name}`);
  moveBtn.append(iconFolderInput(13));
  moveBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    callbacks.onMoveFolder(folder);
  });

  const delBtn = el("button", "btn btn-danger btn-icon btn-sm");
  delBtn.type = "button";
  delBtn.title = "Delete folder";
  delBtn.setAttribute("aria-label", `Delete folder ${folder.name}`);
  delBtn.append(iconTrash(13));
  delBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    callbacks.onDeleteFolder(folder);
  });

  actions.append(renameBtn, moveBtn, delBtn);
  card.append(iconWrap, nameDiv, actions);

  card.addEventListener("click", () => callbacks.onOpenFolder(folder.id));
  card.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && !e.target.closest("button")) {
      e.preventDefault();
      callbacks.onOpenFolder(folder.id);
    }
  });

  return card;
}

function buildProjectRow(project, callbacks) {
  const tr = el("tr", "nm-project-row");
  tr.addEventListener("click", () => callbacks.onOpenProject(project.id));

  const nameTd = el("td");
  nameTd.append(el("span", "nm-project-name", project.name));

  const progressTd = el("td");
  const total = Number(project.paragraph_count) || 0;
  const tagged = Number(project.tagged_count) || 0;
  const pct = total > 0 ? Math.round((tagged / total) * 100) : 0;

  const progWrap = el("div", "nm-project-progress");
  const track = el("span", "nm-mini-progress-track");
  const fill = el("span", "nm-mini-progress-fill");
  fill.style.width = `${pct}%`;
  track.append(fill);
  progWrap.append(track, el("span", "", `${tagged}/${total} (${pct}%)`));
  progressTd.append(progWrap);

  const dateTd = el("td", "nm-project-date", formatProjectDate(project.created_at));

  const actionsTd = el("td", "nm-col-right");
  const actionsWrap = el("div", "nm-table-actions");

  const renameBtn = el("button", "btn btn-icon btn-sm");
  renameBtn.type = "button";
  renameBtn.title = "Rename chapter";
  renameBtn.setAttribute("aria-label", `Rename chapter ${project.name}`);
  renameBtn.append(iconEdit(13));
  renameBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    callbacks.onRenameProject(project);
  });

  const moveBtn = el("button", "btn btn-icon btn-sm");
  moveBtn.type = "button";
  moveBtn.title = "Move to folder";
  moveBtn.setAttribute("aria-label", `Move chapter ${project.name}`);
  moveBtn.append(iconFolderInput(13));
  moveBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    callbacks.onMoveProject(project);
  });

  const delBtn = el("button", "btn btn-danger btn-icon btn-sm");
  delBtn.type = "button";
  delBtn.title = "Delete chapter";
  delBtn.setAttribute("aria-label", `Delete chapter ${project.name}`);
  delBtn.append(iconTrash(13));
  delBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    callbacks.onDeleteProject(project);
  });

  actionsWrap.append(renameBtn, moveBtn, delBtn);
  actionsTd.append(actionsWrap);

  tr.append(nameTd, progressTd, dateTd, actionsTd);
  return tr;
}

export function renderExplorer(els, onOpenProject) {
  renderExplorerStats(els);
  const query = nmState.searchQuery.trim().toLowerCase();

  renderBreadcrumbs(els, () => renderExplorer(els, onOpenProject));

  const visibleFolders = query
    ? nmState.folders.filter((f) => f.name.toLowerCase().includes(query))
    : nmState.folders.filter((f) => f.parent_id === nmState.currentFolderId);

  const visibleProjects = query
    ? nmState.projects.filter((p) => p.name.toLowerCase().includes(query))
    : nmState.projects.filter((p) => p.folder_id === nmState.currentFolderId);

  const callbacks = {
    onOpenFolder: (folderId) => {
      nmState.currentFolderId = folderId;
      nmState.searchQuery = "";
      els.searchInput.value = "";
      renderExplorer(els, onOpenProject);
    },
    onOpenProject,
    onRenameFolder: async (folder) => {
      const name = await showPrompt({
        title: "Rename Folder",
        label: "Folder Name",
        defaultValue: folder.name,
        okLabel: "Rename",
      });
      if (!name || !name.trim() || name.trim() === folder.name) return;
      try {
        await api.updateFolder(folder.id, { name: name.trim() });
        await api.fetchFolders();
        renderExplorer(els, onOpenProject);
        showToast("Folder renamed.", "success");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Failed to rename folder.", "error");
      }
    },
    onMoveFolder: async (folder) => {
      const exclude = collectFolderDescendants(folder.id);
      const options = [
        { id: "", name: "Home (Root)" },
        ...getFolderOptions(nmState.folders, null, 0, exclude),
      ];
      const chosen = await showSelectModal({
        title: "Move Folder",
        message: `Select a new parent folder for "${folder.name}".`,
        label: "Parent Folder",
        options,
        selectedValue: folder.parent_id === null ? "" : String(folder.parent_id),
        okLabel: "Move",
      });
      if (chosen === null) return;
      const targetParentId = chosen === "" ? null : Number(chosen);
      if (targetParentId === folder.parent_id) return;
      try {
        await api.updateFolder(folder.id, { parent_id: targetParentId });
        await api.fetchFolders();
        renderExplorer(els, onOpenProject);
        showToast("Folder moved.", "success");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Failed to move folder.", "error");
      }
    },
    onDeleteFolder: async (folder) => {
      const ok = await showConfirm({
        title: "Delete Folder",
        message: `Delete "${folder.name}" and all subfolders and chapters inside it permanently?`,
        okLabel: "Delete",
        danger: true,
      });
      if (!ok) return;
      try {
        await api.deleteFolder(folder.id);
        await Promise.all([api.fetchFolders(), api.fetchProjects()]);
        renderExplorer(els, onOpenProject);
        showToast("Folder deleted.", "success");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Failed to delete folder.", "error");
      }
    },
    onRenameProject: async (project) => {
      const name = await showPrompt({
        title: "Rename Chapter",
        label: "Chapter Name",
        defaultValue: project.name,
        okLabel: "Rename",
      });
      if (!name || !name.trim() || name.trim() === project.name) return;
      try {
        await api.updateProject(project.id, { name: name.trim() });
        await api.fetchProjects();
        renderExplorer(els, onOpenProject);
        showToast("Chapter renamed.", "success");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Failed to rename chapter.", "error");
      }
    },
    onMoveProject: async (project) => {
      const options = [
        { id: "", name: "Home (Root)" },
        ...getFolderOptions(nmState.folders, null, 0),
      ];
      const chosen = await showSelectModal({
        title: "Move Chapter",
        message: `Select destination folder for "${project.name}".`,
        label: "Destination Folder",
        options,
        selectedValue: project.folder_id === null ? "" : String(project.folder_id),
        okLabel: "Move",
      });
      if (chosen === null) return;
      const targetFolderId = chosen === "" ? null : Number(chosen);
      if (targetFolderId === project.folder_id) return;
      try {
        await api.updateProject(project.id, { folder_id: targetFolderId });
        await api.fetchProjects();
        renderExplorer(els, onOpenProject);
        showToast("Chapter moved.", "success");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Failed to move chapter.", "error");
      }
    },
    onDeleteProject: async (project) => {
      const ok = await showConfirm({
        title: "Delete Chapter",
        message: `Delete "${project.name}"? All paragraphs and tags inside it will be permanently removed.`,
        okLabel: "Delete",
        danger: true,
      });
      if (!ok) return;
      try {
        await api.deleteProject(project.id);
        await api.fetchProjects();
        renderExplorer(els, onOpenProject);
        showToast("Chapter deleted.", "success");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Failed to delete chapter.", "error");
      }
    },
  };

  if (visibleFolders.length === 0) {
    els.foldersSection.hidden = true;
    els.foldersGrid.replaceChildren();
  } else {
    els.foldersSection.hidden = false;
    els.foldersGrid.replaceChildren(
      ...visibleFolders.map((folder) => buildFolderCard(folder, callbacks))
    );
  }

  if (visibleProjects.length === 0) {
    els.projectsSection.hidden = true;
    els.projectsTbody.replaceChildren();
  } else {
    els.projectsSection.hidden = false;
    els.projectsTbody.replaceChildren(
      ...visibleProjects.map((project) => buildProjectRow(project, callbacks))
    );
  }

  const isEmpty = visibleFolders.length === 0 && visibleProjects.length === 0;
  els.explorerEmpty.hidden = !isEmpty;
  if (isEmpty) {
    if (query) {
      els.explorerEmptyTitle.textContent = "No matching folders or chapters";
      els.explorerEmptyDesc.textContent = `Nothing matched "${nmState.searchQuery.trim()}".`;
      els.explorerEmptyBtn.textContent = "Clear search";
      els.explorerEmptyBtn.dataset.emptyMode = "clear";
    } else {
      els.explorerEmptyTitle.textContent = "This folder is empty";
      els.explorerEmptyDesc.textContent =
        "Create a folder or add a chapter to import paragraphs and build hierarchical notes.";
      els.explorerEmptyBtn.textContent = "New Chapter";
      els.explorerEmptyBtn.dataset.emptyMode = "create";
    }
  }
}

export async function promptCreateFolder(els, onOpenProject) {
  const name = await showPrompt({
    title: "New Folder",
    label: "Folder Name",
    placeholder: "e.g. 1 - Ancient, Medieval...",
    okLabel: "Create",
  });
  if (!name || !name.trim()) return;
  try {
    await api.createFolder(name.trim(), nmState.currentFolderId);
    await api.fetchFolders();
    renderExplorer(els, onOpenProject);
    showToast("Folder created.", "success");
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Failed to create folder.", "error");
  }
}

export async function promptCreateProject(els, onOpenProject) {
  const name = await showPrompt({
    title: "New Chapter",
    label: "Chapter Name",
    placeholder: "e.g. Gupta Golden Age",
    okLabel: "Create",
  });
  if (!name || !name.trim()) return;
  try {
    const created = await api.createProject(name.trim(), nmState.currentFolderId);
    await api.fetchProjects();
    renderExplorer(els, onOpenProject);
    showToast("Chapter created.", "success");
    if (onOpenProject && created?.id) {
      await onOpenProject(created.id);
    }
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Failed to create chapter.", "error");
  }
}
