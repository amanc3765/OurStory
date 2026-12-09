/**
 * NoteMaker Single-Paragraph Focus View:
 * prev/next stepping, applied tag pills, and searchable tag picker dropdown.
 */

import { el, showToast } from "../shared/dom.js";
import * as api from "./api.js";
import {
  buildTagCheckboxMenu,
  closeAllDropdowns,
  updateCompletionBar,
} from "./paragraphs.js";
import { nmState } from "./state.js";

export function renderFocusParagraph(els) {
  if (
    nmState.currentFocusIndex === null ||
    nmState.currentFocusIndex < 0 ||
    nmState.currentFocusIndex >= nmState.paragraphs.length
  ) {
    return;
  }

  const para = nmState.paragraphs[nmState.currentFocusIndex];
  els.focusText.textContent = para.content;
  els.focusPos.textContent = `${nmState.currentFocusIndex + 1} / ${nmState.paragraphs.length}`;
  els.focusPrevBtn.disabled = nmState.currentFocusIndex === 0;
  els.focusNextBtn.disabled =
    nmState.currentFocusIndex === nmState.paragraphs.length - 1;

  els.focusTags.replaceChildren(
    ...(para.tags || []).map((t) => el("span", "nm-tag-pill", t.name))
  );

  const wasOpen = els.focusTagMenu.classList.contains("is-open");
  const { menu, searchInput } = buildTagCheckboxMenu(para, async (selectedIds) => {
    try {
      await api.applyParagraphTags(para.id, selectedIds);
      await api.fetchParagraphs();
      renderFocusParagraph(els);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update tags.", "error");
    }
  });

  els.focusTagMenu.replaceChildren(...menu.childNodes);
  els.focusTagMenu.classList.toggle("is-open", wasOpen);
  if (wasOpen && searchInput.isConnected) {
    searchInput.focus();
  }

  updateCompletionBar(els);
}

export function openFocusView(index, els, switchWorkspaceView) {
  if (index < 0 || index >= nmState.paragraphs.length) return;
  nmState.currentFocusIndex = index;
  try {
    localStorage.setItem("ourstory_nm_focus_index", String(index));
  } catch {
    // Ignore storage unavailability
  }
  closeAllDropdowns();
  els.focusTagMenu.classList.remove("is-open");
  switchWorkspaceView("focus");
  renderFocusParagraph(els);
}

export function stepFocusParagraph(delta, els) {
  if (nmState.currentFocusIndex === null) return;
  const next = nmState.currentFocusIndex + delta;
  if (next < 0 || next >= nmState.paragraphs.length) return;
  nmState.currentFocusIndex = next;
  try {
    localStorage.setItem("ourstory_nm_focus_index", String(next));
  } catch {
    // Ignore
  }
  els.focusTagMenu.classList.remove("is-open");
  renderFocusParagraph(els);
}

export function closeFocusView(els, switchWorkspaceView) {
  els.focusTagMenu.classList.remove("is-open");
  nmState.currentFocusIndex = null;
  switchWorkspaceView(nmState.previousView || "paragraphs");
}

export function bindFocusEvents(els, switchWorkspaceView) {
  els.focusPrevBtn.addEventListener("click", () => stepFocusParagraph(-1, els));
  els.focusNextBtn.addEventListener("click", () => stepFocusParagraph(1, els));
  els.focusCloseBtn.addEventListener("click", () =>
    closeFocusView(els, switchWorkspaceView)
  );

  els.focusTagBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = !els.focusTagMenu.classList.contains("is-open");
    closeAllDropdowns();
    if (willOpen) {
      els.focusTagMenu.classList.add("is-open");
      const search = els.focusTagMenu.querySelector(".nm-dropdown-search");
      if (search instanceof HTMLInputElement) {
        search.value = "";
        els.focusTagMenu.querySelectorAll(".nm-dropdown-item").forEach((r) => {
          r.hidden = false;
        });
        window.setTimeout(() => search.focus(), 20);
      }
    }
  });
}
