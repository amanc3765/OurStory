/**
 * NoteMaker application store (folders, projects, paragraphs, tags, view state).
 */

export const nmState = {
  folders: [],
  projects: [],
  paragraphs: [],
  tags: [],
  notesTree: [],
  ideas: [],
  ideasCollapsed: false,
  currentFolderId: null,
  currentProjectId: null,
  activeView: "paragraphs", // "paragraphs" | "notes" | "focus"
  previousView: "paragraphs",
  currentFocusIndex: null,
  showOnlyUntagged: false,
  searchQuery: "",
  draggingTagId: null,
  openDropdownParagraphId: null,
  tagModalTagId: null,
  importModalOpen: false,
};

export function getCurrentProject() {
  if (nmState.currentProjectId === null) return null;
  return nmState.projects.find((p) => p.id === nmState.currentProjectId) || null;
}

export function getFilteredParagraphs() {
  let list = nmState.paragraphs;
  if (nmState.showOnlyUntagged) {
    list = list.filter((p) => !p.tags || p.tags.length === 0);
  }
  const q = nmState.searchQuery.trim().toLowerCase();
  if (q) {
    list = list.filter((p) => {
      if (p.content.toLowerCase().includes(q)) return true;
      return (p.tags || []).some((t) => t.name.toLowerCase().includes(q));
    });
  }
  return list;
}
