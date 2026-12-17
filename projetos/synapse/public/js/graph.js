import { clear, el, svgEl } from "./dom.js";

const KIND_COLOR = {
  system: "#f59e0b",
  agent: "#34d399",
  security: "#fb7185",
  storage: "#38bdf8",
  algorithm: "#a78bfa",
  protocol: "#c084fc",
  threat: "#f43f5e",
  concept: "#a1a1aa",
};

/**
 * Interactive radial-spring SVG Knowledge Graph with node dragging, pan, and zoom.
 */
export function renderKnowledgeGraph(container, graph, onSelectNode) {
  clear(container);
  const rawNodes = graph?.nodes || [];
  const edges = graph?.edges || [];
  if (rawNodes.length === 0) {
    container.appendChild(el("div", { class: "empty", text: "Grafo vazio. Adicione uma memória ou relação para começar." }));
    return;
  }

  const wrap = el("div", { class: "graph-wrap" });
  const svg = svgEl("svg", { role: "img", "aria-label": "Knowledge Graph" });
  const defs = svgEl(
    "defs",
    {},
    svgEl(
      "marker",
      { id: "syn-arr", viewBox: "0 0 10 10", refX: "19", refY: "5", markerWidth: "5", markerHeight: "5", orient: "auto" },
      svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: "#71717a" })
    )
  );
  svg.appendChild(defs);
  const vp = svgEl("g");
  const edgeLayer = svgEl("g");
  const nodeLayer = svgEl("g");
  vp.append(edgeLayer, nodeLayer);
  svg.appendChild(vp);

  // Deterministic initial radial layout (highest-weight nodes near center)
  const nodes = rawNodes.map((n, i) => {
    const ring = i === 0 ? 0 : i < 7 ? 1 : 2;
    const radius = ring === 0 ? 0 : ring === 1 ? 155 : 275;
    const count = ring === 1 ? Math.min(6, rawNodes.length - 1) : Math.max(1, rawNodes.length - 7);
    const idx = ring === 1 ? i - 1 : i - 7;
    const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
    return { ...n, x: 440 + Math.cos(angle) * radius, y: 210 + Math.sin(angle) * radius };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));

  // Lightweight spring relaxation (40 deterministic steps)
  for (let iter = 0; iter < 40; iter++) {
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.max(20, Math.hypot(dx, dy));
        const rep = 4200 / (d * d);
        a.x -= (dx / d) * rep; a.y -= (dy / d) * rep;
        b.x += (dx / d) * rep; b.y += (dy / d) * rep;
      }
    }
    for (const e of edges) {
      const a = byId.get(e.source), b = byId.get(e.target);
      if (!a || !b) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      const pull = (d - 145) * 0.04;
      a.x += (dx / d) * pull; a.y += (dy / d) * pull;
      b.x -= (dx / d) * pull; b.y -= (dy / d) * pull;
    }
  }

  let scale = 0.9, tx = 0, ty = 0;
  const apply = () => vp.setAttribute("transform", `translate(${tx},${ty}) scale(${scale})`);
  function fit() {
    const rect = wrap.getBoundingClientRect();
    const w = Math.max(300, rect.width || 700), h = Math.max(240, rect.height || 400);
    const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y);
    const minX = Math.min(...xs) - 70, maxX = Math.max(...xs) + 70;
    const minY = Math.min(...ys) - 50, maxY = Math.max(...ys) + 50;
    scale = Math.min(1.1, Math.max(0.35, Math.min(w / (maxX - minX), h / (maxY - minY))));
    tx = (w - (maxX - minX) * scale) / 2 - minX * scale;
    ty = (h - (maxY - minY) * scale) / 2 - minY * scale;
    apply();
  }

  function draw() {
    clear(edgeLayer);
    clear(nodeLayer);
    const light = document.documentElement.getAttribute("data-theme") === "light";
    for (const e of edges) {
      const a = byId.get(e.source), b = byId.get(e.target);
      if (!a || !b) continue;
      edgeLayer.appendChild(svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: "#52525b", "stroke-width": Math.min(3, 1.2 + (e.weight || 1) * 0.2), "stroke-opacity": "0.65", "marker-end": "url(#syn-arr)" }));
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      edgeLayer.appendChild(svgEl("text", { x: mx, y: my - 4, "text-anchor": "middle", fill: "#71717a", "font-size": "9", "font-family": "ui-monospace,monospace" }, e.relation));
    }
    for (const n of nodes) {
      const color = KIND_COLOR[n.kind] || KIND_COLOR.concept;
      const r = Math.min(20, 11 + Math.log1p(n.weight || 1) * 4);
      const g = svgEl("g", { transform: `translate(${n.x},${n.y})`, style: "cursor:move;" });
      g.appendChild(svgEl("circle", { r: r + 4, fill: color, "fill-opacity": "0.14" }));
      g.appendChild(svgEl("circle", { r, fill: light ? "#ffffff" : "#11111c", stroke: color, "stroke-width": "2.2" }));
      g.appendChild(svgEl("text", { y: r + 14, "text-anchor": "middle", fill: light ? "#18181b" : "#f4f4f5", "font-size": "11", "font-weight": "700" }, n.name));
      g.appendChild(svgEl("text", { y: r + 25, "text-anchor": "middle", fill: "#71717a", "font-size": "8.5", "font-family": "ui-monospace,monospace" }, n.kind));

      let moved = false;
      g.addEventListener("pointerdown", (ev) => {
        ev.stopPropagation();
        moved = false;
        const sx = ev.clientX, sy = ev.clientY, ox = n.x, oy = n.y;
        const onMove = (me) => {
          const dx = (me.clientX - sx) / scale, dy = (me.clientY - sy) / scale;
          if (Math.hypot(dx, dy) > 3) moved = true;
          n.x = ox + dx; n.y = oy + dy;
          draw();
        };
        const onUp = () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      });
      g.addEventListener("click", (ev) => { ev.stopPropagation(); if (!moved) onSelectNode?.(n); });
      nodeLayer.appendChild(g);
    }
  }

  svg.addEventListener("pointerdown", (ev) => {
    const sx = ev.clientX, sy = ev.clientY, otx = tx, oty = ty;
    const onMove = (me) => { tx = otx + (me.clientX - sx); ty = oty + (me.clientY - sy); apply(); };
    const onUp = () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  });
  svg.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    scale = Math.min(2, Math.max(0.3, scale * (ev.deltaY < 0 ? 1.12 : 0.9)));
    apply();
  }, { passive: false });

  draw();
  wrap.append(
    svg,
    el(
      "div",
      { class: "graph-ctrls" },
      el("button", { type: "button", class: "btn btn-sm", text: "−", onClick: () => { scale = Math.max(0.3, scale * 0.85); apply(); } }),
      el("button", { type: "button", class: "btn btn-sm", text: "+", onClick: () => { scale = Math.min(2, scale * 1.15); apply(); } }),
      el("button", { type: "button", class: "btn btn-sm", text: "Ajustar", onClick: fit })
    )
  );
  container.appendChild(wrap);
  requestAnimationFrame(fit);
}
