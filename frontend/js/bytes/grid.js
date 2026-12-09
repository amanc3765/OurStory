/**
 * Byte card grid, grouped section headings with horizontal dividers,
 * and archive load-error state. Reused from Sutra with quick edit action.
 */

import { buildEraDot, el, safeAccent } from "../shared/dom.js";
import { iconEdit } from "../shared/icons.js";
import { buildThreePills, renderActiveStatus } from "./filters.js";
import {
  buildGroupedSections,
  getFilteredBytes,
  getPeriodMeta,
} from "./state.js";

function buildByteCard(item, headingTag = "h2") {
  const periodMeta = getPeriodMeta(item.period);
  const article = el("article", "byte-card byte-card--text");
  article.dataset.byteId = item.id;
  article.style.setProperty("--era-color", safeAccent(periodMeta.accent));
  article.tabIndex = 0;
  article.setAttribute("role", "button");
  article.setAttribute("aria-label", `Open byte: ${item.question}`);

  const body = el("div", "byte-card-body");

  const topRow = el("div", "card-top-row");
  const dateEl = el("p", "card-date", item.dateLabel || "");
  const editBtn = el("button", "card-quick-edit");
  editBtn.type = "button";
  editBtn.dataset.editByte = item.id;
  editBtn.title = "Edit or re-sort byte";
  editBtn.setAttribute("aria-label", `Edit byte: ${item.question}`);
  editBtn.append(iconEdit(13));
  topRow.append(dateEl, editBtn);

  body.append(
    topRow,
    el(headingTag, "card-hook", item.question),
    el("p", "card-summary", item.explanation)
  );

  const footer = el("div", "card-footer");
  const pillsWrap = el("div", "card-tags");
  pillsWrap.append(...buildThreePills(item, periodMeta, "card"));
  footer.append(pillsWrap, el("span", "card-read-cue", "Focus \u2192"));
  body.append(footer);

  article.append(body);
  return article;
}

function buildThemeSubgroup({ theme, items }) {
  const group = el("div", "byte-theme-group");

  const header = el("div", "byte-theme-header");
  const countLabel = `${items.length} ${items.length === 1 ? "byte" : "bytes"}`;
  const rule = el("span", "byte-theme-rule");
  rule.setAttribute("aria-hidden", "true");
  header.append(
    el("h3", "byte-theme-title", theme),
    rule,
    el("span", "byte-theme-count", countLabel)
  );

  const grid = el("div", "byte-section-grid");
  grid.append(...items.map((item) => buildByteCard(item, "h4")));

  group.append(header, grid);
  return group;
}

function buildSectionBlock({ kicker, title, span, accent, items, themeGroups }) {
  const section = el("section", "byte-section");
  section.style.setProperty("--era-color", safeAccent(accent));

  const header = el("div", "byte-section-header");
  const headingWrap = el("div", "byte-section-heading");

  if (kicker) {
    const kickerEl = el("span", "byte-section-kicker");
    kickerEl.append(buildEraDot(), el("span", "", kicker));
    headingWrap.append(kickerEl);
  }

  headingWrap.append(el("h2", "byte-section-title", title));

  const countLabel = `${items.length} ${items.length === 1 ? "byte" : "bytes"}`;
  const metaText = span ? `${span} \u00b7 ${countLabel}` : countLabel;
  header.append(headingWrap, el("span", "byte-section-meta", metaText));

  section.append(header);

  if (themeGroups && themeGroups.length > 0) {
    const groupsWrap = el("div", "byte-theme-groups");
    groupsWrap.append(...themeGroups.map(buildThemeSubgroup));
    section.append(groupsWrap);
  } else {
    const grid = el("div", "byte-section-grid");
    grid.append(...items.map((item) => buildByteCard(item, "h3")));
    section.append(grid);
  }

  return section;
}

export function renderBytesGrid(els) {
  const filtered = getFilteredBytes();
  renderActiveStatus(els, filtered.length);

  if (filtered.length === 0) {
    els.byteGrid.classList.remove("byte-grid--grouped");
    els.byteGrid.replaceChildren();
    els.emptyState.hidden = false;
    return;
  }

  els.emptyState.hidden = true;
  const sections = buildGroupedSections(filtered);

  if (sections && sections.length > 0) {
    els.byteGrid.classList.add("byte-grid--grouped");
    const fragmentNodes = [];
    sections.forEach((section, index) => {
      if (index > 0) {
        fragmentNodes.push(el("hr", "byte-section-divider"));
      }
      fragmentNodes.push(buildSectionBlock(section));
    });
    els.byteGrid.replaceChildren(...fragmentNodes);
    return;
  }

  els.byteGrid.classList.remove("byte-grid--grouped");
  els.byteGrid.replaceChildren(...filtered.map((item) => buildByteCard(item, "h2")));
}

export function renderBytesLoadError(els) {
  els.resultsCount.textContent = "Could not load bytes archive.";
  const box = el("div", "empty-state empty-state--full");
  box.append(el("h3", "", "Unable to load history bytes"));

  const msg = document.createElement("p");
  msg.append(
    "Make sure the local server is running via ",
    el("code", "", "python3 server.py"),
    " and open http://127.0.0.1:8080."
  );
  box.append(msg);
  els.byteGrid.replaceChildren(box);
}
