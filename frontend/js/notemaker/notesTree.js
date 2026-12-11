/**
 * NoteMaker Hierarchical Notes Tree View, Video Script Ideas Panel,
 * and H1–H4 Markdown Export.
 */

import { el, showToast } from "../shared/dom.js";
import { iconEdit, iconTrash } from "../shared/icons.js";
import { showConfirm, showPrompt } from "../shared/modals.js";
import * as api from "./api.js";
import { getCurrentProject, nmState } from "./state.js";

function countSubtreeParagraphs(node) {
  let count = (node.paragraphs || []).length;
  for (const child of node.children || []) {
    count += countSubtreeParagraphs(child);
  }
  return count;
}

function getCollapsedTagIds(els) {
  const collapsed = new Set();
  els.notesTree
    .querySelectorAll(".nm-tree-node.is-collapsed")
    .forEach((nodeEl) => {
      if (nodeEl.id.startsWith("notes-tag-")) {
        collapsed.add(nodeEl.id);
      }
    });
  return collapsed;
}

function getParagraphChapterNumber(paragraphId) {
  const idx = nmState.paragraphs.findIndex((p) => p.id === paragraphId);
  return idx !== -1 ? idx + 1 : null;
}

function buildIdeaCountMaps() {
  const tagCounts = new Map();
  const paraCounts = new Map();
  for (const idea of nmState.ideas || []) {
    if (idea.node_type === "tag" && idea.tag_id !== null) {
      tagCounts.set(idea.tag_id, (tagCounts.get(idea.tag_id) || 0) + 1);
    } else if (idea.node_type === "paragraph" && idea.paragraph_id !== null) {
      paraCounts.set(
        idea.paragraph_id,
        (paraCounts.get(idea.paragraph_id) || 0) + 1
      );
    }
  }
  return { tagCounts, paraCounts };
}

/* --------------------------------------------------------------------------
   Script Ideas Collection Panel (Above Hierarchical Notes)
   -------------------------------------------------------------------------- */
export function highlightTagInNotesTree(tagId) {
  const target = document.getElementById(`notes-tag-${tagId}`);
  if (!target) return;

  let parent = target.parentElement;
  while (parent) {
    if (parent.classList.contains("nm-tree-node")) {
      parent.classList.remove("is-collapsed");
    }
    parent = parent.parentElement;
  }
  target.classList.remove("is-collapsed");

  const header = target.querySelector(":scope > .nm-tree-tag-header");
  (header || target).scrollIntoView({ behavior: "smooth", block: "center" });
  if (header) {
    header.classList.remove("is-highlighted");
    void header.offsetWidth;
    header.classList.add("is-highlighted");
  }
}

export function highlightParagraphInNotesTree(els, paragraphId) {
  const target = els.notesTree.querySelector(
    `.nm-tree-paragraph[data-tree-paragraph-id="${paragraphId}"]`
  );
  if (!target) return;

  let parent = target.parentElement;
  while (parent) {
    if (parent.classList.contains("nm-tree-node")) {
      parent.classList.remove("is-collapsed");
    }
    parent = parent.parentElement;
  }
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  target.classList.remove("is-highlighted");
  void target.offsetWidth;
  target.classList.add("is-highlighted");
}

function buildIdeaListItem(idea, els, onIdeasChanged) {
  const li = el("li", "nm-idea-item");
  const row = el("div", "nm-idea-row");
  const main = el("div", "nm-idea-main");

  const isParagraph = idea.node_type === "paragraph";
  const badgeCls = isParagraph
    ? "nm-idea-node-badge nm-idea-node-badge--paragraph"
    : "nm-idea-node-badge";

  let badgeLabel;
  let badgeTitle;
  if (isParagraph) {
    const numPart = idea.paragraph_number ? `#${idea.paragraph_number} \u00b7 ` : "";
    badgeLabel = `Para ${numPart}ID ${idea.paragraph_id}`;
    badgeTitle = idea.paragraph_preview
      ? `Jump to paragraph: "${idea.paragraph_preview}"`
      : "Jump to paragraph in tree";
  } else {
    const subCount = idea.subtree_paragraph_count ?? 0;
    badgeLabel = `Tag \u00b7 ${idea.tag_path || idea.tag_name}`;
    badgeTitle = `Jump to tag "${idea.tag_path || idea.tag_name}" (${subCount} ${subCount === 1 ? "paragraph" : "paragraphs"} in subtree)`;
  }

  const nodeBtn = el("button", badgeCls, badgeLabel);
  nodeBtn.type = "button";
  nodeBtn.title = badgeTitle;
  nodeBtn.addEventListener("click", () => {
    if (isParagraph) {
      highlightParagraphInNotesTree(els, idea.paragraph_id);
    } else {
      highlightTagInNotesTree(idea.tag_id);
    }
  });

  const textSpan = el("span", "nm-idea-text", idea.idea_text);
  main.append(nodeBtn, textSpan);

  const actions = el("div", "nm-idea-actions");

  const editBtn = el("button", "btn btn-ghost btn-icon btn-sm");
  editBtn.type = "button";
  editBtn.title = "Edit idea";
  editBtn.setAttribute("aria-label", "Edit script idea");
  editBtn.append(iconEdit(13));
  editBtn.addEventListener("click", async () => {
    const updated = await showPrompt({
      title: "Edit Script Idea",
      message: `Linked to ${badgeLabel}`,
      label: "Video Script Idea",
      defaultValue: idea.idea_text,
      multiline: true,
      okLabel: "Save Idea",
    });
    if (!updated || !updated.trim() || updated.trim() === idea.idea_text) return;
    try {
      await api.updateIdea(idea.id, updated.trim());
      await onIdeasChanged();
      showToast("Idea updated.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not update idea.", "error");
    }
  });

  const delBtn = el("button", "btn btn-danger btn-icon btn-sm");
  delBtn.type = "button";
  delBtn.title = "Delete idea";
  delBtn.setAttribute("aria-label", "Delete script idea");
  delBtn.append(iconTrash(13));
  delBtn.addEventListener("click", async () => {
    const ok = await showConfirm({
      title: "Delete Script Idea",
      message: `Remove this idea linked to ${badgeLabel}?`,
      okLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteIdea(idea.id);
      await onIdeasChanged();
      showToast("Idea removed.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not delete idea.", "error");
    }
  });

  actions.append(editBtn, delBtn);
  row.append(main, actions);
  li.append(row);
  return li;
}

export function renderIdeasPanel(els, onIdeasChanged) {
  const ideas = nmState.ideas || [];
  els.ideasCount.textContent = `${ideas.length} ${ideas.length === 1 ? "idea" : "ideas"}`;
  els.ideasBody.hidden = nmState.ideasCollapsed;
  els.ideasToggleBtn.textContent = nmState.ideasCollapsed ? "Show" : "Hide";
  els.ideasToggleBtn.setAttribute("aria-expanded", String(!nmState.ideasCollapsed));

  if (ideas.length === 0) {
    els.ideasEmpty.hidden = false;
    els.ideasList.hidden = true;
    els.ideasList.replaceChildren();
    return;
  }

  els.ideasEmpty.hidden = true;
  els.ideasList.hidden = false;
  els.ideasList.replaceChildren(
    ...ideas.map((idea) => buildIdeaListItem(idea, els, onIdeasChanged))
  );
}

/* --------------------------------------------------------------------------
   Prompt Add Idea Linked to a Tag or Paragraph Node
   -------------------------------------------------------------------------- */
async function promptAddIdeaForNode({ nodeType, tagId, paragraphId, nodeLabel, detail }, onIdeasChanged) {
  const text = await showPrompt({
    title: "Add Script Idea",
    message: `Link a video script idea to ${nodeLabel}${detail ? ` (${detail})` : ""}.`,
    label: "Idea for Video Script",
    placeholder: "e.g. Highlight the contrast between standardized bricks and lack of palace monuments...",
    multiline: true,
    okLabel: "Add Idea",
  });
  if (!text || !text.trim()) return;

  try {
    await api.createIdea({
      nodeType,
      tagId,
      paragraphId,
      ideaText: text.trim(),
    });
    await onIdeasChanged();
    showToast("Script idea added.", "success");
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Could not add idea.", "error");
  }
}

/* --------------------------------------------------------------------------
   Hierarchical Notes Tree Rendering
   -------------------------------------------------------------------------- */
function buildTreeNode(node, depth, parentPath, ideaCounts, collapsedIds, callbacks) {
  const clampedDepth = Math.min(depth, 4);
  const fullPath = parentPath ? `${parentPath} \u203a ${node.name}` : node.name;
  const nodeDomId = `notes-tag-${node.id}`;

  const wrapper = el(
    "div",
    `nm-tree-node nm-tree-tag-node-depth-${clampedDepth}${collapsedIds.has(nodeDomId) ? " is-collapsed" : ""}`
  );
  wrapper.id = nodeDomId;

  const header = el("div", "nm-tree-tag-header");
  const left = el("div", "nm-tree-tag-left");
  left.append(
    el("span", "nm-tree-chevron", "\u25be"),
    el("span", "nm-tree-tag-name", node.name)
  );

  const right = el("div", "nm-tree-tag-right");
  const tagIdeaCount = ideaCounts.tagCounts.get(node.id) || 0;
  if (tagIdeaCount > 0) {
    right.append(
      el(
        "span",
        "nm-node-idea-pill",
        `${tagIdeaCount} ${tagIdeaCount === 1 ? "idea" : "ideas"}`
      )
    );
  }

  const totalCount = countSubtreeParagraphs(node);
  right.append(
    el(
      "span",
      "nm-tree-tag-count",
      `${totalCount} ${totalCount === 1 ? "para" : "paras"}`
    )
  );

  const addTagIdeaBtn = el("button", "nm-add-idea-btn", "+ Add Idea");
  addTagIdeaBtn.type = "button";
  addTagIdeaBtn.dataset.addTagIdea = String(node.id);
  addTagIdeaBtn.title = `Add a script idea linked to tag "${fullPath}"`;
  addTagIdeaBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    promptAddIdeaForNode(
      {
        nodeType: "tag",
        tagId: node.id,
        paragraphId: null,
        nodeLabel: `Tag "${fullPath}"`,
        detail: `${totalCount} ${totalCount === 1 ? "paragraph" : "paragraphs"} in subtree`,
      },
      callbacks.onIdeasChanged
    );
  });
  right.append(addTagIdeaBtn);

  header.append(left, right);
  header.addEventListener("click", () => {
    wrapper.classList.toggle("is-collapsed");
  });
  wrapper.append(header);

  if (node.paragraphs && node.paragraphs.length > 0) {
    const paraList = el("div", "nm-tree-paragraphs");
    node.paragraphs.forEach((p) => {
      const pEl = el("div", "nm-tree-paragraph");
      pEl.dataset.treeParagraphId = String(p.id);

      const pTop = el("div", "nm-tree-para-top");
      const pMeta = el("div", "nm-tree-para-meta");
      const chapterNum = getParagraphChapterNumber(p.id);
      const idLabel = chapterNum ? `#${chapterNum} \u00b7 ID ${p.id}` : `ID ${p.id}`;
      pMeta.append(el("span", "nm-tree-para-id", idLabel));

      const pIdeaCount = ideaCounts.paraCounts.get(p.id) || 0;
      if (pIdeaCount > 0) {
        pMeta.append(
          el(
            "span",
            "nm-node-idea-pill",
            `${pIdeaCount} ${pIdeaCount === 1 ? "idea" : "ideas"}`
          )
        );
      }

      const addParaIdeaBtn = el("button", "nm-add-idea-btn", "+ Add Idea");
      addParaIdeaBtn.type = "button";
      addParaIdeaBtn.dataset.addParaIdea = String(p.id);
      addParaIdeaBtn.title = `Add a script idea linked to paragraph ${idLabel}`;
      addParaIdeaBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        promptAddIdeaForNode(
          {
            nodeType: "paragraph",
            tagId: null,
            paragraphId: p.id,
            nodeLabel: `Paragraph ${idLabel}`,
            detail: fullPath,
          },
          callbacks.onIdeasChanged
        );
      });

      pTop.append(pMeta, addParaIdeaBtn);

      const contentEl = el("p", "nm-tree-para-content", p.content);
      contentEl.title = "Click to inspect or re-tag in Focus View";
      contentEl.addEventListener("click", () => {
        const idx = nmState.paragraphs.findIndex((para) => para.id === p.id);
        if (idx !== -1) callbacks.onOpenFocus(idx);
      });

      pEl.append(pTop, contentEl);
      paraList.append(pEl);
    });
    wrapper.append(paraList);
  }

  if (node.children && node.children.length > 0) {
    const childrenWrap = el("div", "nm-tree-children");
    node.children.forEach((child) => {
      childrenWrap.append(
        buildTreeNode(child, depth + 1, fullPath, ideaCounts, collapsedIds, callbacks)
      );
    });
    wrapper.append(childrenWrap);
  }

  return wrapper;
}

export function renderNotesTree(nodes, els, callbacks) {
  nmState.notesTree = nodes || [];
  renderIdeasPanel(els, callbacks.onIdeasChanged);

  if (!nodes || nodes.length === 0) {
    const empty = el("div", "empty-state");
    empty.append(
      el("h3", "", "No hierarchical notes yet"),
      el(
        "p",
        "",
        "Create tags in the left sidebar and assign them to paragraphs to generate your structured outline."
      )
    );
    els.notesTree.replaceChildren(empty);
    return;
  }

  const collapsedIds = getCollapsedTagIds(els);
  const ideaCounts = buildIdeaCountMaps();

  els.notesTree.replaceChildren(
    ...nodes.map((node) =>
      buildTreeNode(node, 1, "", ideaCounts, collapsedIds, callbacks)
    )
  );
}

export function toggleAllTreeNodes(els, collapse) {
  els.notesTree.querySelectorAll(".nm-tree-node").forEach((node) => {
    node.classList.toggle("is-collapsed", collapse);
  });
}

export async function exportNotesToMarkdown() {
  let notes;
  try {
    notes = await api.fetchNotesTree();
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Failed to load notes for export.", "error");
    return;
  }

  if (!notes || notes.length === 0) {
    showToast("Create tags and tag paragraphs before exporting.", "error");
    return;
  }

  const convert = (nodes, depth = 1) => {
    let md = "";
    const heading = "#".repeat(Math.min(depth, 4));
    for (const node of nodes) {
      md += `${heading} ${node.name}\n\n`;
      if (node.paragraphs && node.paragraphs.length > 0) {
        for (const p of node.paragraphs) {
          md += `${p.content}\n\n`;
        }
      }
      if (node.children && node.children.length > 0) {
        md += convert(node.children, depth + 1);
      }
    }
    return md;
  };

  const proj = getCurrentProject();
  const safeBase = proj
    ? proj.name.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "").toLowerCase()
    : "notes";
  const defaultName = `${safeBase || "notes"}_notes.md`;

  const fileName = await showPrompt({
    title: "Export Notes to Markdown",
    message: "Exports your 4-level tag hierarchy as nested H1–H4 headings.",
    label: "File Name",
    defaultValue: defaultName,
    okLabel: "Download .md",
  });
  if (!fileName || !fileName.trim()) return;

  let finalName = fileName.trim().replace(/[/\\]/g, "_");
  if (!finalName.toLowerCase().endsWith(".md")) {
    finalName += ".md";
  }

  const blob = new Blob([convert(notes)], {
    type: "text/markdown;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = finalName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Exported ${finalName}`, "success");
}
