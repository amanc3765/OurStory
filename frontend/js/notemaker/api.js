/**
 * NoteMaker REST API client built on the shared local API adapter.
 */

import { apiDelete, apiGet, apiPost, apiPut } from "../shared/apiClient.js";
import { nmState } from "./state.js";

export async function fetchFolders() {
  nmState.folders = await apiGet("/api/folders");
  return nmState.folders;
}

export function createFolder(name, parentId = nmState.currentFolderId) {
  return apiPost("/api/folders", { name, parent_id: parentId });
}

export function updateFolder(id, updates) {
  return apiPut(`/api/folders/${id}`, updates);
}

export function deleteFolder(id) {
  return apiDelete(`/api/folders/${id}`);
}

export async function fetchProjects() {
  nmState.projects = await apiGet("/api/projects");
  return nmState.projects;
}

export function createProject(name, folderId = nmState.currentFolderId) {
  return apiPost("/api/projects", { name, folder_id: folderId });
}

export function updateProject(id, updates) {
  return apiPut(`/api/projects/${id}`, updates);
}

export function deleteProject(id) {
  return apiDelete(`/api/projects/${id}`);
}

export async function fetchParagraphs() {
  if (!nmState.currentProjectId) {
    nmState.paragraphs = [];
    return [];
  }
  nmState.paragraphs = await apiGet(
    `/api/paragraphs?project_id=${encodeURIComponent(nmState.currentProjectId)}`
  );
  return nmState.paragraphs;
}

export function createParagraph(content, index = null) {
  const payload = { content, project_id: nmState.currentProjectId };
  if (index !== null && index !== "") payload.index = index;
  return apiPost("/api/paragraphs", payload);
}

export function updateParagraph(paraId, content) {
  return apiPut(`/api/paragraphs/${paraId}`, { content });
}

export function deleteParagraph(paraId) {
  return apiDelete(`/api/paragraphs/${paraId}`);
}

export function deleteAllParagraphs() {
  return apiDelete(
    `/api/paragraphs?project_id=${encodeURIComponent(nmState.currentProjectId)}`
  );
}

export function reorderParagraph(paraId, direction) {
  return apiPost("/api/paragraphs/reorder", {
    paragraph_id: paraId,
    direction,
  });
}

export function extractChapterContent(content) {
  return apiPost("/api/paragraphs/extract_content", {
    content,
    project_id: nmState.currentProjectId,
  });
}

export async function fetchTags() {
  if (!nmState.currentProjectId) {
    nmState.tags = [];
    return [];
  }
  nmState.tags = await apiGet(
    `/api/tags?project_id=${encodeURIComponent(nmState.currentProjectId)}`
  );
  return nmState.tags;
}

export function createTag(name, parentId = null) {
  return apiPost("/api/tags", {
    name,
    parent_id: parentId,
    project_id: nmState.currentProjectId,
  });
}

export function updateTag(tagId, updates) {
  return apiPut(`/api/tags/${tagId}`, updates);
}

export function deleteTag(tagId) {
  return apiDelete(`/api/tags/${tagId}`);
}

export function applyParagraphTags(paraId, tagIds) {
  return apiPost(`/api/paragraphs/${paraId}/tags`, { tag_ids: tagIds });
}

export function fetchNotesTree() {
  if (!nmState.currentProjectId) return Promise.resolve([]);
  return apiGet(
    `/api/notes?project_id=${encodeURIComponent(nmState.currentProjectId)}`
  );
}

export async function fetchIdeas() {
  if (!nmState.currentProjectId) {
    nmState.ideas = [];
    return [];
  }
  nmState.ideas = await apiGet(
    `/api/ideas?project_id=${encodeURIComponent(nmState.currentProjectId)}`
  );
  return nmState.ideas;
}

export function createIdea({ nodeType, tagId = null, paragraphId = null, ideaText }) {
  return apiPost("/api/ideas", {
    project_id: nmState.currentProjectId,
    node_type: nodeType,
    tag_id: tagId,
    paragraph_id: paragraphId,
    idea_text: ideaText,
  });
}

export function updateIdea(ideaId, ideaText) {
  return apiPut(`/api/ideas/${ideaId}`, { idea_text: ideaText });
}

export function deleteIdea(ideaId) {
  return apiDelete(`/api/ideas/${ideaId}`);
}
