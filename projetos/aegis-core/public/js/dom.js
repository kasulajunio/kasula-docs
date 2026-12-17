const SVG_NS = "http://www.w3.org/2000/svg";

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class" || k === "className") node.className = v;
    else if (k === "text") node.textContent = String(v);
    else if (k === "style" && typeof v === "object") Object.assign(node.style, v);
    else if (k === "dataset" && typeof v === "object") Object.assign(node.dataset, v);
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) node.setAttribute(k, "");
    else node.setAttribute(k, String(v));
  }
  for (const child of children.flat(Infinity)) {
    if (child === undefined || child === null || child === false) continue;
    node.appendChild(typeof child === "object" && child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function svgEl(tag, attrs = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null) continue;
    if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
    else node.setAttribute(k, String(v));
  }
  for (const child of children.flat(Infinity)) {
    if (child === undefined || child === null || child === false) continue;
    node.appendChild(typeof child === "object" && child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export function statusColor(status) {
  switch (status) {
    case "succeeded":
    case "approved":
    case "CLOSED":
    case "requeued":
      return "emerald";
    case "running":
    case "queued":
      return "cyan";
    case "waiting_approval":
    case "retrying":
    case "pending":
    case "HALF_OPEN":
      return "amber";
    case "failed":
    case "rejected":
    case "OPEN":
    case "open":
    case "expired":
      return "rose";
    default:
      return "";
  }
}

const STATUS_LABEL = {
  queued: "Na fila",
  pending: "Pendente",
  running: "Executando",
  retrying: "Retry",
  waiting_approval: "Aprovação",
  succeeded: "Sucesso",
  failed: "Falhou",
  skipped: "Ignorado",
  cancelled: "Cancelado",
  approved: "Aprovado",
  rejected: "Rejeitado",
  open: "Aberto",
  requeued: "Reenfileirado",
  discarded: "Descartado",
  CLOSED: "FECHADO",
  OPEN: "ABERTO",
  HALF_OPEN: "MEIO-ABERTO",
};

export function statusBadge(status) {
  const tone = statusColor(status);
  const cls = `badge ${tone} ${status === "running" || status === "retrying" ? "running" : ""}`.trim();
  return el("span", { class: cls }, el("span", { class: "badge-dot" }), STATUS_LABEL[status] || status || "-");
}

export function fmtMs(ms) {
  if (ms === null || ms === undefined) return "—";
  const n = Number(ms);
  if (n < 1000) return `${Math.round(n)} ms`;
  if (n < 60000) return `${(n / 1000).toFixed(2)} s`;
  return `${Math.floor(n / 60000)}m ${Math.round((n % 60000) / 1000)}s`;
}

export function fmtDate(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    return String(iso);
  }
}

export function fmtUptime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

export async function copyText(str, label = "Copiado!") {
  try {
    await navigator.clipboard.writeText(String(str));
    toast(label, "emerald");
  } catch {
    const ta = document.createElement("textarea");
    ta.value = String(str);
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    toast(label, "emerald");
  }
}

export function toast(message, tone = "") {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const item = el("div", { class: `toast ${tone}` }, el("span", { text: message }));
  root.appendChild(item);
  setTimeout(() => item.remove(), 3800);
}

export function openModal({ title, body, footer = null, wide = false, onClose = null }) {
  const root = document.getElementById("modal-root");
  clear(root);
  const close = () => {
    root.classList.remove("open");
    clear(root);
    onClose?.();
  };
  const modal = el(
    "div",
    { class: `modal ${wide ? "wide" : ""}`, role: "dialog", "aria-modal": "true" },
    el(
      "div",
      { class: "modal-head" },
      el("h3", { text: title }),
      el("button", { type: "button", class: "btn btn-ghost btn-sm", text: "✕", onClick: close, "aria-label": "Fechar" })
    ),
    el("div", { class: "modal-body" }, body),
    footer ? el("div", { class: "modal-foot" }, footer) : null
  );
  root.onclick = (e) => {
    if (e.target === root) close();
  };
  root.appendChild(modal);
  root.classList.add("open");
  return { close };
}
