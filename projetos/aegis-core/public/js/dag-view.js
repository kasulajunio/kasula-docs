import { el, svgEl, clear } from "./dom.js";

const TYPE_META = {
  transform: { label: "TRANSFORM", color: "#38bdf8", icon: "ƒ" },
  condition: { label: "BRANCH", color: "#f59e0b", icon: "◇" },
  http: { label: "HTTP", color: "#10b981", icon: "⇄" },
  crypto: { label: "CRYPTO", color: "#a78bfa", icon: "⌘" },
  delay: { label: "DELAY", color: "#94a3b8", icon: "◷" },
  approval: { label: "APPROVAL", color: "#fb923c", icon: "✓" },
  kv: { label: "KV STATE", color: "#2dd4bf", icon: "▤" },
  notify: { label: "NOTIFY", color: "#f472b6", icon: "◉" },
};

const STATUS_STROKE = {
  succeeded: "#10b981",
  running: "#38bdf8",
  queued: "#38bdf8",
  retrying: "#f59e0b",
  waiting_approval: "#f59e0b",
  failed: "#f43f5e",
  cancelled: "#64748b",
  skipped: "#475569",
  pending: "#334155",
};

const NODE_W = 200;
const NODE_H = 68;

/**
 * Interactive SVG DAG Canvas with pan, zoom, fit-to-view, node selection,
 * draggable positions, and live execution status overlays.
 */
export function renderDagCanvas(container, { definition, stepMap = null, selectedNodeId = null, onSelectNode = null, draggable = false, onNodeMoved = null, compact = false }) {
  clear(container);
  const nodes = (definition?.nodes || []).map((n, idx) => ({
    ...n,
    position: n.position ? { ...n.position } : { x: 40 + (idx % 4) * 250, y: 50 + Math.floor(idx / 4) * 120 },
  }));
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  const shell = el("div", { class: `dag-shell ${compact ? "compact" : ""}` });
  const svg = svgEl("svg", { class: "dag-svg", role: "img", "aria-label": "Grafo DAG do workflow" });

  const defs = svgEl(
    "defs",
    {},
    svgEl(
      "marker",
      { id: "aegis-arrow", viewBox: "0 0 10 10", refX: "8", refY: "5", markerWidth: "6", markerHeight: "6", orient: "auto-start-reverse" },
      svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: "#64748b" })
    ),
    svgEl(
      "marker",
      { id: "aegis-arrow-ok", viewBox: "0 0 10 10", refX: "8", refY: "5", markerWidth: "6", markerHeight: "6", orient: "auto-start-reverse" },
      svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: "#10b981" })
    ),
    svgEl(
      "marker",
      { id: "aegis-arrow-run", viewBox: "0 0 10 10", refX: "8", refY: "5", markerWidth: "6", markerHeight: "6", orient: "auto-start-reverse" },
      svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: "#38bdf8" })
    )
  );
  svg.appendChild(defs);

  const viewport = svgEl("g");
  const edgesLayer = svgEl("g");
  const nodesLayer = svgEl("g");
  viewport.appendChild(edgesLayer);
  viewport.appendChild(nodesLayer);
  svg.appendChild(viewport);

  let scale = 1;
  let tx = 20;
  let ty = 20;

  function applyTransform() {
    viewport.setAttribute("transform", `translate(${tx}, ${ty}) scale(${scale})`);
  }

  function fitToView() {
    if (nodes.length === 0) return;
    const rect = shell.getBoundingClientRect();
    const vw = Math.max(300, rect.width || 800);
    const vh = Math.max(220, rect.height || 360);
    const minX = Math.min(...nodes.map((n) => n.position.x));
    const minY = Math.min(...nodes.map((n) => n.position.y));
    const maxX = Math.max(...nodes.map((n) => n.position.x + NODE_W));
    const maxY = Math.max(...nodes.map((n) => n.position.y + NODE_H));
    const pad = 44;
    const bw = Math.max(100, maxX - minX);
    const bh = Math.max(80, maxY - minY);
    scale = Math.min(1.05, Math.max(0.35, Math.min((vw - pad * 2) / bw, (vh - pad * 2) / bh)));
    tx = (vw - bw * scale) / 2 - minX * scale;
    ty = (vh - bh * scale) / 2 - minY * scale;
    applyTransform();
  }

  function drawEdges() {
    clear(edgesLayer);
    for (const target of nodes) {
      for (const depId of target.dependsOn || []) {
        const src = nodeById.get(depId);
        if (!src) continue;
        const x1 = src.position.x + NODE_W;
        const y1 = src.position.y + NODE_H / 2;
        const x2 = target.position.x;
        const y2 = target.position.y + NODE_H / 2;
        const dx = Math.max(46, Math.abs(x2 - x1) * 0.45);
        const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

        const srcStatus = stepMap?.get(src.id)?.status;
        const tgtStatus = stepMap?.get(target.id)?.status;
        let stroke = "#475569";
        let marker = "url(#aegis-arrow)";
        let extraCls = "";
        let opacity = "0.75";

        if (tgtStatus === "running" || tgtStatus === "retrying" || srcStatus === "running") {
          stroke = "#38bdf8";
          marker = "url(#aegis-arrow-run)";
          extraCls = "dag-edge-active";
          opacity = "1";
        } else if (srcStatus === "succeeded" && tgtStatus !== "skipped") {
          stroke = "#10b981";
          marker = "url(#aegis-arrow-ok)";
          opacity = "0.95";
        } else if (tgtStatus === "skipped") {
          stroke = "#475569";
          opacity = "0.35";
        }

        edgesLayer.appendChild(
          svgEl("path", {
            d,
            fill: "none",
            stroke,
            "stroke-width": extraCls ? "2.4" : "1.8",
            "stroke-opacity": opacity,
            "marker-end": marker,
            class: extraCls,
          })
        );

        if (target.when && typeof target.when === "object" && target.when.node === src.id) {
          const mx = (x1 + x2) / 2;
          const my = (y1 + y2) / 2 - 8;
          const lbl = target.when.equals === true ? "SIM" : target.when.equals === false ? "NÃO" : String(target.when.equals);
          edgesLayer.appendChild(
            svgEl("rect", { x: mx - 18, y: my - 9, width: 36, height: 15, rx: 4, fill: "#0f172a", stroke: "#475569", "stroke-width": "1" })
          );
          edgesLayer.appendChild(
            svgEl("text", { x: mx, y: my + 2, "text-anchor": "middle", fill: "#cbd5e1", "font-size": "9", "font-weight": "700", "font-family": "ui-monospace,monospace" }, lbl)
          );
        }
      }
    }
  }

  function drawNodes() {
    clear(nodesLayer);
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    for (const node of nodes) {
      const meta = TYPE_META[node.type] || { label: node.type.toUpperCase(), color: "#94a3b8", icon: "•" };
      const step = stepMap?.get(node.id);
      const st = step?.status;
      const isSelected = selectedNodeId === node.id;
      const borderColor = isSelected ? "#38bdf8" : st ? STATUS_STROKE[st] || "#334155" : isLight ? "#cbd5e1" : "#263248";
      const fill = isLight ? "#ffffff" : "#0e1525";
      const textMain = isLight ? "#0f172a" : "#f1f5f9";
      const textSub = isLight ? "#475569" : "#94a3b8";

      const g = svgEl("g", {
        transform: `translate(${node.position.x}, ${node.position.y})`,
        style: `cursor: ${draggable ? "move" : "pointer"}; opacity: ${st === "skipped" ? 0.55 : 1};`,
      });

      g.appendChild(
        svgEl("rect", {
          width: NODE_W,
          height: NODE_H,
          rx: 10,
          fill,
          stroke: borderColor,
          "stroke-width": isSelected || st === "running" || st === "failed" ? "2.4" : "1.5",
          "stroke-dasharray": st === "skipped" ? "5 4" : undefined,
        })
      );

      // Left type accent bar
      g.appendChild(svgEl("rect", { x: 0, y: 10, width: 4, height: NODE_H - 20, rx: 2, fill: st ? STATUS_STROKE[st] || meta.color : meta.color }));

      // Type badge
      g.appendChild(svgEl("text", { x: 14, y: 22, fill: meta.color, "font-size": "9.5", "font-weight": "700", "font-family": "ui-monospace,monospace", "letter-spacing": "0.5" }, `${meta.icon} ${meta.label}`));

      // Right metadata (duration or retry)
      const rightText = step ? (step.durationMs !== null && step.durationMs !== undefined ? `${step.durationMs}ms` : st || "") : (node.retry?.maxAttempts > 1 ? `×${node.retry.maxAttempts}` : "");
      if (rightText) {
        g.appendChild(svgEl("text", { x: NODE_W - 12, y: 22, "text-anchor": "end", fill: textSub, "font-size": "9.5", "font-family": "ui-monospace,monospace" }, rightText));
      }

      // Node name
      const title = node.name.length > 22 ? node.name.slice(0, 21) + "…" : node.name;
      g.appendChild(svgEl("text", { x: 14, y: 42, fill: textMain, "font-size": "12", "font-weight": "700" }, title));

      // Node id
      g.appendChild(svgEl("text", { x: 14, y: 57, fill: textSub, "font-size": "10", "font-family": "ui-monospace,monospace" }, node.id));

      // Input / output port dots
      if ((node.dependsOn || []).length > 0) {
        g.appendChild(svgEl("circle", { cx: 0, cy: NODE_H / 2, r: 4, fill: borderColor }));
      }
      if (nodes.some((o) => (o.dependsOn || []).includes(node.id))) {
        g.appendChild(svgEl("circle", { cx: NODE_W, cy: NODE_H / 2, r: 4, fill: borderColor }));
      }

      let dragMoved = false;
      g.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        dragMoved = false;
        const startX = e.clientX;
        const startY = e.clientY;
        const origX = node.position.x;
        const origY = node.position.y;

        if (!draggable) return;
        const onMove = (me) => {
          const dx = (me.clientX - startX) / scale;
          const dy = (me.clientY - startY) / scale;
          if (Math.hypot(dx, dy) > 4) dragMoved = true;
          node.position.x = Math.round((origX + dx) / 10) * 10;
          node.position.y = Math.round((origY + dy) / 10) * 10;
          g.setAttribute("transform", `translate(${node.position.x}, ${node.position.y})`);
          drawEdges();
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          if (dragMoved) onNodeMoved?.(node.id, { ...node.position });
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      });

      g.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!dragMoved) onSelectNode?.(node);
      });

      nodesLayer.appendChild(g);
    }
  }

  // Pan canvas
  svg.addEventListener("pointerdown", (e) => {
    const startX = e.clientX;
    const startY = e.clientY;
    const origTx = tx;
    const origTy = ty;
    const onMove = (me) => {
      tx = origTx + (me.clientX - startX);
      ty = origTy + (me.clientY - startY);
      applyTransform();
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  });

  svg.addEventListener("wheel", (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    scale = Math.min(1.8, Math.max(0.28, scale * factor));
    applyTransform();
  }, { passive: false });

  drawEdges();
  drawNodes();

  const controls = el(
    "div",
    { class: "dag-controls" },
    el("button", { type: "button", class: "btn btn-sm", text: "−", title: "Afastar", onClick: () => { scale = Math.max(0.28, scale * 0.85); applyTransform(); } }),
    el("button", { type: "button", class: "btn btn-sm", text: "+", title: "Aproximar", onClick: () => { scale = Math.min(1.8, scale * 1.18); applyTransform(); } }),
    el("button", { type: "button", class: "btn btn-sm", text: "Ajustar", title: "Enquadrar grafo", onClick: fitToView })
  );

  const legend = el(
    "div",
    { class: "dag-legend" },
    el("span", { text: `${nodes.length} nós` }),
    el("span", { text: draggable ? "Arraste nós · Scroll zoom" : "Clique em um nó para inspecionar" })
  );

  shell.appendChild(svg);
  shell.appendChild(controls);
  shell.appendChild(legend);
  container.appendChild(shell);

  requestAnimationFrame(fitToView);
}
