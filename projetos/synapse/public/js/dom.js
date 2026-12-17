const SVG_NS = "http://www.w3.org/2000/svg";

export function el(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = String(v);
    else if (k === "style" && typeof v === "object") Object.assign(n.style, v);
    else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) n.setAttribute(k, "");
    else n.setAttribute(k, String(v));
  }
  for (const c of children.flat(Infinity)) {
    if (c === undefined || c === null || c === false) continue;
    n.appendChild(typeof c === "object" && c.nodeType ? c : document.createTextNode(String(c)));
  }
  return n;
}

export function svgEl(tag, attrs = {}, ...children) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null) continue;
    if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2).toLowerCase(), v);
    else n.setAttribute(k, String(v));
  }
  for (const c of children.flat(Infinity)) {
    if (c === undefined || c === null || c === false) continue;
    n.appendChild(typeof c === "object" && c.nodeType ? c : document.createTextNode(String(c)));
  }
  return n;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export function toast(msg, tone = "") {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const item = el("div", { class: `toast ${tone}`, text: msg });
  root.appendChild(item);
  setTimeout(() => item.remove(), 3500);
}

export async function copyText(str, msg = "Copiado!") {
  try {
    await navigator.clipboard.writeText(String(str));
  } catch {
    const ta = document.createElement("textarea");
    ta.value = String(str);
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
  }
  toast(msg, "mint");
}

export function fmtDate(iso) {
  if (!iso) return "—";
  try { return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }); }
  catch { return String(iso); }
}

export function openModal({ title, body, footer }) {
  const root = document.getElementById("modal-root");
  clear(root);
  const close = () => { root.classList.remove("open"); clear(root); };
  root.onclick = (e) => { if (e.target === root) close(); };
  root.appendChild(
    el(
      "div",
      { class: "modal", role: "dialog", "aria-modal": "true" },
      el("div", { class: "modal-head" }, el("h3", { text: title }), el("button", { type: "button", class: "btn btn-sm", text: "✕", onClick: close })),
      el("div", { class: "modal-body" }, body),
      footer ? el("div", { class: "modal-foot" }, footer) : null
    )
  );
  root.classList.add("open");
  return { close };
}
