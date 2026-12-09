/**
 * NoteMaker Hierarchical Notes Tree View & H1–H4 Markdown Export.
 * Reused and hardened from Indian-History/NoteMaker.
 */

import { el, showToast } from "../shared/dom.js";
import { showPrompt } from "../shared/modals.js";
import * as api from "./api.js";
import { getCurrentProject, nmState } from "./state.js";

function countSubtreeParagraphs(node) {
  let count = (node.paragraphs || []).length;
  for (const child of node.children || []) {
    count += countSubtreeParagraphs(child);
  }
  return count;
}

function buildTreeNode(node, depth, onOpenFocus) {
  const clampedDepth = Math.min(depth, 4);
  const wrapper = el("div", `nm-tree-node nm-tree-tag-node-depth-${clampedDepth}`);
  wrapper.id = `notes-tag-${node.id}`;

  const header = el("div", "nm-tree-tag-header");
  const left = el("div", "nm-tree-tag-left");
  left.append(
    el("span", "nm-tree-chevron", "\u25be"),
    el("span", "nm-tree-tag-name", node.name)
  );

  const totalCount = countSubtreeParagraphs(node);
  const countEl = el(
    "span",
    "nm-tree-tag-count",
    `${totalCount} ${totalCount === 1 ? "para" : "paras"}`
  );
  header.append(left, countEl);
  header.addEventListener("click", () => {
    wrapper.classList.toggle("is-collapsed");
  });
  wrapper.append(header);

  if (node.paragraphs && node.paragraphs.length > 0) {
    const paraList = el("div", "nm-tree-paragraphs");
    node.paragraphs.forEach((p) => {
      const pEl = el("div", "nm-tree-paragraph", p.content);
      pEl.title = "Click to inspect or re-tag in Focus View";
      pEl.addEventListener("click", () => {
        const idx = nmState.paragraphs.findIndex((para) => para.id === p.id);
        if (idx !== -1) onOpenFocus(idx);
      });
      paraList.append(pEl);
    });
    wrapper.append(paraList);
  }

  if (node.children && node.children.length > 0) {
    const childrenWrap = el("div", "nm-tree-children");
    node.children.forEach((child) => {
      childrenWrap.append(buildTreeNode(child, depth + 1, onOpenFocus));
    });
    wrapper.append(childrenWrap);
  }

  return wrapper;
}

export function renderNotesTree(nodes, els, onOpenFocus) {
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

  els.notesTree.replaceChildren(
    ...nodes.map((node) => buildTreeNode(node, 1, onOpenFocus))
  );
}

export function toggleAllTreeNodes(els, collapse) {
  els.notesTree.querySelectorAll(".nm-tree-node").forEach((node) => {
    node.classList.toggle("is-collapsed", collapse);
  });
}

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
  target.scrollIntoView({ behavior: "smooth", block: "center" });

  const header = target.querySelector(":scope > .nm-tree-tag-header");
  if (header) {
    header.classList.remove("is-highlighted");
    // Trigger reflow to restart animation if clicked repeatedly
    void header.offsetWidth;
    header.classList.add("is-highlighted");
  }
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
