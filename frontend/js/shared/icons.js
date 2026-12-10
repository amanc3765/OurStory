/**
 * Zero-dependency inline SVG icon builders using createElementNS.
 * Avoids external CDN script tags and eliminates innerHTML usage.
 */

const SVG_NS = "http://www.w3.org/2000/svg";

function svgNode(tag, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function makeIcon(size, drawFn, strokeWidth = 1.8) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "icon-svg");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", String(strokeWidth));
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  drawFn(svg);
  return svg;
}

export function iconFolder(size = 24) {
  return makeIcon(size, (svg) => {
    svg.append(
      svgNode("path", {
        d: "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
      })
    );
  }, 1.6);
}

export function iconFolderInput(size = 14) {
  return makeIcon(size, (svg) => {
    svg.append(
      svgNode("path", {
        d: "M2 9V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-1",
      }),
      svgNode("path", { d: "M2 13h10" }),
      svgNode("path", { d: "m9 16 3-3-3-3" })
    );
  });
}

export function iconEdit(size = 14) {
  return makeIcon(size, (svg) => {
    svg.append(
      svgNode("path", { d: "M12 20h9" }),
      svgNode("path", { d: "M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" })
    );
  });
}

export function iconTrash(size = 14) {
  return makeIcon(size, (svg) => {
    svg.append(
      svgNode("polyline", { points: "3 6 5 6 21 6" }),
      svgNode("path", { d: "M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" }),
      svgNode("path", { d: "M10 11v6" }),
      svgNode("path", { d: "M14 11v6" }),
      svgNode("path", { d: "M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" })
    );
  });
}

export function iconTag(size = 14) {
  return makeIcon(size, (svg) => {
    svg.append(
      svgNode("path", {
        d: "M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z",
      }),
      svgNode("circle", { cx: 7.5, cy: 7.5, r: 0.7, fill: "currentColor" })
    );
  });
}

export function iconSettings(size = 14) {
  return makeIcon(size, (svg) => {
    svg.append(
      svgNode("circle", { cx: 12, cy: 12, r: 3 }),
      svgNode("path", {
        d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
      })
    );
  });
}

export function iconBookmark(size = 14, filled = false) {
  return makeIcon(size, (svg) => {
    svg.append(
      svgNode("path", {
        d: "m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z",
        fill: filled ? "currentColor" : "none",
      })
    );
  });
}

export function iconChevronUp(size = 14) {
  return makeIcon(size, (svg) => {
    svg.append(svgNode("polyline", { points: "18 15 12 9 6 15" }));
  });
}

export function iconChevronDown(size = 14) {
  return makeIcon(size, (svg) => {
    svg.append(svgNode("polyline", { points: "6 9 12 15 18 9" }));
  });
}

export function iconMoreVertical(size = 14) {
  return makeIcon(size, (svg) => {
    svg.append(
      svgNode("circle", { cx: 12, cy: 5, r: 1.2, fill: "currentColor" }),
      svgNode("circle", { cx: 12, cy: 12, r: 1.2, fill: "currentColor" }),
      svgNode("circle", { cx: 12, cy: 19, r: 1.2, fill: "currentColor" })
    );
  });
}

export function iconCopy(size = 14) {
  return makeIcon(size, (svg) => {
    svg.append(
      svgNode("rect", { x: 9, y: 9, width: 13, height: 13, rx: 2, ry: 2 }),
      svgNode("path", { d: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" })
    );
  });
}

export function iconDownload(size = 14) {
  return makeIcon(size, (svg) => {
    svg.append(
      svgNode("path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }),
      svgNode("polyline", { points: "7 10 12 15 17 10" }),
      svgNode("line", { x1: 12, y1: 15, x2: 12, y2: 3 })
    );
  });
}

export function iconCheck(size = 14) {
  return makeIcon(size, (svg) => {
    svg.append(svgNode("polyline", { points: "20 6 9 17 4 12" }));
  });
}
