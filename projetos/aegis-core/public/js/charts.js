import { el, svgEl, clear, fmtMs } from "./dom.js";

const BAR_COLORS = {
  succeeded: "#10b981",
  failed: "#f43f5e",
  running: "#38bdf8",
  queued: "#38bdf8",
  waiting_approval: "#f59e0b",
  cancelled: "#64748b",
  retrying: "#f59e0b",
  skipped: "#475569",
};

/**
 * Crisp SVG latency bar chart for recent workflow executions.
 */
export function renderLatencyChart(container, series, onSelectRun) {
  clear(container);
  if (!series || series.length === 0) {
    container.appendChild(el("div", { class: "empty", text: "Nenhuma execução registrada ainda." }));
    return;
  }
  const W = 640;
  const H = 190;
  const padL = 48;
  const padR = 14;
  const padT = 16;
  const padB = 34;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const maxVal = Math.max(100, ...series.map((s) => Number(s.durationMs) || 0));

  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, style: "width:100%;height:190px;display:block;" });

  // Horizontal grid lines
  for (let i = 0; i <= 4; i++) {
    const val = Math.round((maxVal / 4) * i);
    const y = padT + innerH - (i / 4) * innerH;
    svg.appendChild(svgEl("line", { x1: padL, y1: y, x2: W - padR, y2: y, stroke: "rgba(148,163,184,0.14)", "stroke-width": "1" }));
    svg.appendChild(svgEl("text", { x: padL - 6, y: y + 3, "text-anchor": "end", fill: "#64748b", "font-size": "9.5", "font-family": "ui-monospace,monospace" }, `${val}`));
  }

  const slot = innerW / series.length;
  const barW = Math.min(38, Math.max(10, slot * 0.62));

  series.forEach((item, idx) => {
    const dur = Math.max(6, Number(item.durationMs) || 0);
    const h = Math.max(4, (dur / maxVal) * innerH);
    const x = padL + idx * slot + (slot - barW) / 2;
    const y = padT + innerH - h;
    const color = BAR_COLORS[item.status] || "#38bdf8";

    const rect = svgEl("rect", {
      x,
      y,
      width: barW,
      height: h,
      rx: 4,
      fill: color,
      "fill-opacity": "0.85",
      style: "cursor:pointer;",
    });
    rect.appendChild(svgEl("title", {}, `${item.label} · ${item.status} · ${fmtMs(item.durationMs)}`));
    rect.addEventListener("click", () => onSelectRun?.(item.id));
    svg.appendChild(rect);

    const short = `#${idx + 1}`;
    svg.appendChild(svgEl("text", { x: x + barW / 2, y: H - 14, "text-anchor": "middle", fill: "#64748b", "font-size": "9.5", "font-family": "ui-monospace,monospace" }, short));
  });

  svg.appendChild(svgEl("text", { x: padL, y: H - 2, fill: "#64748b", "font-size": "9" }, "Últimas execuções (duração em ms · clique em uma barra para inspecionar)"));
  container.appendChild(svg);
}

/**
 * Gantt waterfall timeline for step executions inside a single run.
 */
export function renderGantt(container, run, selectedNodeId, onSelectStep) {
  clear(container);
  const steps = run?.steps || [];
  if (steps.length === 0) {
    container.appendChild(el("div", { class: "empty", text: "Sem passos registrados." }));
    return;
  }

  const starts = steps.map((s) => (s.startedAt ? new Date(s.startedAt).getTime() : null)).filter((n) => n !== null);
  const ends = steps.map((s) => (s.finishedAt ? new Date(s.finishedAt).getTime() : s.startedAt ? Date.now() : null)).filter((n) => n !== null);
  const minT = starts.length ? Math.min(...starts) : Date.now();
  const maxT = ends.length ? Math.max(...ends, minT + 10) : minT + 100;
  const span = Math.max(10, maxT - minT);

  const list = el("div", { style: { display: "flex", flexDirection: "column", gap: "6px" } });
  for (const s of steps) {
    const sStart = s.startedAt ? new Date(s.startedAt).getTime() : minT;
    const sDur = s.durationMs ?? (s.startedAt && s.finishedAt ? new Date(s.finishedAt).getTime() - sStart : 0);
    const leftPct = s.startedAt ? Math.min(96, Math.max(0, ((sStart - minT) / span) * 100)) : 0;
    const widthPct = s.status === "skipped" || !s.startedAt ? 1.5 : Math.max(2.5, Math.min(100 - leftPct, (Math.max(1, sDur) / span) * 100));
    const color = BAR_COLORS[s.status] || "#64748b";

    const row = el(
      "div",
      {
        style: {
          display: "grid",
          gridTemplateColumns: "180px 1fr 74px",
          gap: "10px",
          alignItems: "center",
          padding: "5px 8px",
          borderRadius: "7px",
          cursor: "pointer",
          background: selectedNodeId === s.nodeId ? "var(--cyan-bg)" : "transparent",
          border: `1px solid ${selectedNodeId === s.nodeId ? "rgba(56,189,248,0.35)" : "transparent"}`,
        },
        onClick: () => onSelectStep?.(s.nodeId),
      },
      el(
        "div",
        { class: "truncate", style: { fontSize: "12px", fontWeight: "600" }, title: `${s.nodeName} (${s.nodeId})` },
        el("span", { style: { display: "inline-block", width: "7px", height: "7px", borderRadius: "50%", background: color, marginRight: "7px" } }),
        s.nodeName
      ),
      el(
        "div",
        { style: { position: "relative", height: "14px", background: "var(--surface-3)", borderRadius: "4px", overflow: "hidden" } },
        el("div", {
          style: {
            position: "absolute",
            left: `${leftPct}%`,
            width: `${widthPct}%`,
            top: "2px",
            bottom: "2px",
            background: color,
            borderRadius: "3px",
            opacity: s.status === "skipped" ? 0.35 : 0.92,
          },
          title: `${s.status} · ${fmtMs(sDur)}`,
        })
      ),
      el("div", { class: "mono muted", style: { textAlign: "right", fontSize: "11px" }, text: fmtMs(s.durationMs) })
    );
    list.appendChild(row);
  }
  container.appendChild(list);
}
