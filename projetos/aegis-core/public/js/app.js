import { api, connectEventStream, getToken, setToken } from "./api.js";
import { clear, copyText, el, fmtDate, fmtMs, fmtUptime, openModal, statusBadge, toast } from "./dom.js";
import { renderDagCanvas } from "./dag-view.js";
import { renderGantt, renderLatencyChart } from "./charts.js";
import { renderApiExplorerView, renderApprovalsView, renderAuditView, renderIamView, renderSecretsView, renderTriggersView } from "./views-ops.js";

const NAV_GROUPS = [
  {
    label: "Operações",
    items: [
      { id: "dashboard", label: "Command Center", icon: "◈", sub: "Observabilidade, latência e telemetria SSE" },
      { id: "workflows", label: "Workflows Studio", icon: "⬡", sub: "Editor visual DAG, versões e rollback" },
      { id: "runs", label: "Execuções & Replay", icon: "▶", sub: "Gantt timeline, logs e replay seletivo" },
      { id: "approvals", label: "Aprovações & DLQ", icon: "✓", sub: "Gates humanos (HITL) e Dead-Letter Queue" },
    ],
  },
  {
    label: "Plataforma",
    items: [
      { id: "secrets", label: "Secrets Vault", icon: "⌘", sub: "Envelope encryption AES-256-GCM (KMS)" },
      { id: "triggers", label: "Triggers & Sandbox", icon: "⇄", sub: "Webhooks HMAC, scheduler, inbox e KV" },
    ],
  },
  {
    label: "Governança",
    items: [
      { id: "audit", label: "Audit Ledger", icon: "⛓", sub: "Cadeia criptográfica imutável SHA-256" },
      { id: "iam", label: "Acesso & IAM", icon: "◎", sub: "RBAC multi-tenant, membros e API Keys" },
      { id: "api", label: "API Explorer", icon: "{ }", sub: "Especificação OpenAPI 3.1 interativa" },
    ],
  },
];

const state = {
  publicConfig: { demoMode: false, version: "1.0.0" },
  session: null,
  route: "dashboard",
  sseState: "offline",
  disconnectSse: null,
  events: [],
  badges: { approvals: 0, dlq: 0 },
  selectedWorkflowId: null,
  workflowTab: "graph",
  selectedNodeId: null,
  selectedRunId: null,
  selectedStepId: null,
  runFilter: "",
  drawerOpen: false,
  refreshTimer: null,
};

const appRoot = document.getElementById("app");

function initTheme() {
  const saved = localStorage.getItem("aegis_theme") || "dark";
  document.documentElement.setAttribute("data-theme", saved);
}

function toggleTheme() {
  const curr = document.documentElement.getAttribute("data-theme") || "dark";
  const next = curr === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("aegis_theme", next);
  renderActiveView();
}

function canPerm(perm) {
  return state.session?.permissions?.includes(perm);
}

async function boot() {
  initTheme();
  window.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && state.session) {
      e.preventDefault();
      openCommandPalette();
    }
  });

  try {
    state.publicConfig = await api("GET", "/api/v1/config/public");
  } catch {
    state.publicConfig = { demoMode: false, version: "1.0.0" };
  }

  if (getToken()) {
    try {
      state.session = await api("GET", "/api/v1/auth/me");
      enterConsole();
      return;
    } catch {
      setToken("");
    }
  }
  renderLogin();
}

// ==================== LOGIN ====================

function renderLogin() {
  state.disconnectSse?.();
  state.disconnectSse = null;
  clear(appRoot);

  const emailIn = el("input", { class: "input", type: "email", placeholder: "owner@aegis.local", autocomplete: "username" });
  const passIn = el("input", { class: "input", type: "password", placeholder: "Sua senha", autocomplete: "current-password" });
  const errEl = el("div", { style: { color: "var(--rose)", fontSize: "12px", marginBottom: "10px", minHeight: "16px" } });

  async function doLogin(e) {
    e?.preventDefault();
    errEl.textContent = "";
    try {
      const res = await api("POST", "/api/v1/auth/login", { body: { email: emailIn.value, password: passIn.value } });
      setToken(res.token);
      state.session = res;
      toast(`Bem-vindo, ${res.user.name}!`, "emerald");
      enterConsole();
    } catch (err) {
      errEl.textContent = err.message;
    }
  }

  async function doDemo(role) {
    errEl.textContent = "";
    try {
      const res = await api("POST", "/api/v1/auth/demo", { body: { role } });
      setToken(res.token);
      state.session = res;
      toast(`Sessão demo iniciada (${res.user.role.toUpperCase()})`, "emerald");
      enterConsole();
    } catch (err) {
      errEl.textContent = err.message;
    }
  }

  const demoBox = state.publicConfig.demoMode
    ? el(
        "div",
        { class: "demo-box" },
        el("div", { class: "demo-box-head" }, el("span", { text: "Acesso rápido ao sandbox local" }), el("span", { class: "badge cyan", text: "DEMO LOCAL" })),
        el(
          "div",
          { class: "demo-roles" },
          el("button", { type: "button", class: "demo-role-btn", onClick: () => doDemo("owner") }, el("strong", { text: "Owner" }), el("span", { text: "Acesso total + IAM" })),
          el("button", { type: "button", class: "demo-role-btn", onClick: () => doDemo("operator") }, el("strong", { text: "Operator" }), el("span", { text: "SRE · Workflows" })),
          el("button", { type: "button", class: "demo-role-btn", onClick: () => doDemo("viewer") }, el("strong", { text: "Viewer" }), el("span", { text: "Auditor · Leitura" }))
        )
      )
    : null;

  const features = [
    ["Motor DAG Assíncrono", "Fan-out paralelo, ramificação condicional, retries exponenciais e replay seletivo."],
    ["Cofre KMS AES-256-GCM", "Envelope encryption com DEK único por versão, AAD e redação automática em logs."],
    ["Auditoria SHA-256", "Ledger encadeado imutável com verificador instantâneo de adulteração."],
    ["Zero-Trust & RBAC", "Multi-tenant, scrypt, JWT HS256, API keys com escopo, SSRF guard e HMAC webhooks."],
  ];

  appRoot.appendChild(
    el(
      "div",
      { class: "login-shell" },
      el(
        "section",
        { class: "login-hero" },
        el(
          "div",
          { class: "login-brand" },
          el("img", { src: "./favicon.svg", alt: "", width: 38, height: 38 }),
          el("div", {}, el("strong", { text: "AEGIS CORE" }), el("span", { text: `ENTERPRISE CONTROL PLANE · v${state.publicConfig.version}` }))
        ),
        el(
          "div",
          { class: "login-copy" },
          el("span", { class: "badge emerald", text: "SELF-HOSTED · ZERO DEPENDÊNCIAS" }),
          el("h1", { text: "Orquestração, segredos e auditoria em um só núcleo." }),
          el("p", { text: "Execute pipelines DAG resilientes com aprovações humanas, circuit breakers, cofre criptográfico AES-256-GCM e telemetria SSE em tempo real." }),
          el("div", { class: "login-features" }, features.map(([t, d]) => el("div", { class: "login-feat" }, el("strong", { text: t }), el("span", { text: d }))))
        ),
        el("div", { class: "mono dim", style: { fontSize: "11px" }, text: `Node.js 22 · SQLite WAL · KMS ${state.publicConfig.kmsFingerprint || "ativo"} · OpenAPI 3.1` })
      ),
      el(
        "section",
        { class: "login-panel" },
        el(
          "div",
          { class: "login-card" },
          el("h2", { text: "Entrar no Console" }),
          el("p", { text: "Autenticação protegida com scrypt + JWT HS256." }),
          el(
            "form",
            { onSubmit: doLogin },
            el("div", { class: "field" }, el("label", { text: "E-mail corporativo" }), emailIn),
            el("div", { class: "field" }, el("label", { text: "Senha" }), passIn),
            errEl,
            el("button", { type: "submit", class: "btn btn-primary", style: { width: "100%", padding: "9px 14px" }, text: "Autenticar" })
          ),
          demoBox
        )
      )
    )
  );
}

// ==================== CONSOLE SHELL ====================

let viewContainer = null;
let topTitleEl = null;
let topSubEl = null;
let ssePillEl = null;
let sseTextEl = null;
let sidebarEl = null;
let backdropEl = null;
const navButtons = new Map();
const badgeEls = {};

function enterConsole() {
  state.events = [];
  clear(appRoot);
  navButtons.clear();

  const tenantSel = el(
    "select",
    {
      class: "tenant-select",
      "aria-label": "Selecionar tenant",
      onChange: async (e) => {
        try {
          const res = await api("POST", "/api/v1/auth/switch-tenant", { body: { tenantId: e.target.value } });
          setToken(res.token);
          state.session = res;
          state.selectedWorkflowId = null;
          state.selectedRunId = null;
          toast(`Tenant alterado: ${res.tenant.name}`, "emerald");
          enterConsole();
        } catch (err) {
          toast(err.message, "rose");
        }
      },
    },
    (state.session.tenants || []).map((t) => el("option", { value: t.id, text: `${t.name} (${t.role})`, selected: t.id === state.session.tenant.id }))
  );

  const navScroll = el("nav", { class: "nav-scroll", "aria-label": "Navegação principal" });
  for (const grp of NAV_GROUPS) {
    const gEl = el("div", { class: "nav-group" }, el("div", { class: "nav-group-label", text: grp.label }));
    for (const item of grp.items) {
      const badge = item.id === "approvals" ? el("span", { class: "nav-badge", style: { display: "none" }, text: "0" }) : null;
      if (badge) badgeEls[item.id] = badge;
      const btn = el(
        "button",
        {
          type: "button",
          class: `nav-item ${state.route === item.id ? "active" : ""}`,
          onClick: () => navigate(item.id),
        },
        el("span", { class: "nav-icon", text: item.icon }),
        el("span", { text: item.label }),
        badge
      );
      navButtons.set(item.id, btn);
      gEl.appendChild(btn);
    }
    navScroll.appendChild(gEl);
  }

  const initials = (state.session.user.name || "AE").split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase();
  sidebarEl = el(
    "aside",
    { class: "sidebar" },
    el(
      "div",
      { class: "sidebar-brand" },
      el("img", { src: "./favicon.svg", alt: "", width: 28, height: 28 }),
      el("div", {}, el("strong", { text: "AEGIS CORE" }), el("span", { text: `CONTROL PLANE v${state.publicConfig.version}` }))
    ),
    el("div", { class: "tenant-wrap" }, el("div", { class: "tenant-label", text: "Workspace / Tenant" }), tenantSel),
    navScroll,
    el(
      "div",
      { class: "sidebar-foot" },
      el(
        "div",
        { class: "user-chip" },
        el("div", { class: "avatar", text: initials }),
        el("div", { class: "user-meta" }, el("strong", { text: state.session.user.name }), el("span", { text: `${state.session.user.role} · ${state.session.tenant.slug}` }))
      ),
      el(
        "div",
        { class: "btn-row" },
        el("button", { type: "button", class: "btn btn-sm", style: { flex: "1" }, text: "◐ Tema", onClick: toggleTheme }),
        el("button", {
          type: "button",
          class: "btn btn-sm btn-danger",
          style: { flex: "1" },
          text: "Sair",
          onClick: async () => {
            await api("POST", "/api/v1/auth/logout").catch(() => {});
            setToken("");
            state.session = null;
            renderLogin();
          },
        })
      )
    )
  );

  backdropEl = el("div", { class: "drawer-backdrop", onClick: () => setDrawer(false) });

  topTitleEl = el("h1", { class: "topbar-title" });
  topSubEl = el("span", { class: "topbar-sub" });
  sseTextEl = el("span", { text: "Conectando" });
  ssePillEl = el("div", { class: "sse-pill" }, el("span", { class: "sse-dot" }), sseTextEl);

  const topbar = el(
    "header",
    { class: "topbar" },
    el(
      "div",
      { class: "topbar-left" },
      el("button", { type: "button", class: "btn btn-sm menu-toggle", text: "☰", "aria-label": "Abrir menu", onClick: () => setDrawer(!state.drawerOpen) }),
      topTitleEl,
      topSubEl
    ),
    el(
      "div",
      { class: "topbar-right" },
      el("button", { type: "button", class: "cmd-btn", onClick: openCommandPalette }, el("span", { text: "Buscar ação..." }), el("kbd", { text: "Ctrl K" })),
      ssePillEl
    )
  );

  viewContainer = el("main", { class: "content" });
  const mainCol = el("div", { class: "main-col" }, topbar, viewContainer);
  appRoot.appendChild(el("div", { class: "shell" }, backdropEl, sidebarEl, mainCol));

  startSse();
  navigate(state.route);
}

function setDrawer(open) {
  state.drawerOpen = open;
  sidebarEl?.classList.toggle("open", open);
  backdropEl?.classList.toggle("open", open);
}

function startSse() {
  state.disconnectSse?.();
  state.disconnectSse = connectEventStream({
    onState(s) {
      state.sseState = s;
      if (!ssePillEl || !sseTextEl) return;
      ssePillEl.classList.toggle("live", s === "live");
      sseTextEl.textContent = s === "live" ? "SSE ao vivo" : s === "connecting" ? "Conectando" : "Reconectando";
    },
    onEvent(type, payload) {
      if (type === "connected") return;
      state.events.unshift({ ts: payload.ts || new Date().toISOString(), type, data: payload.data || payload });
      if (state.events.length > 80) state.events.pop();

      if (type === "approval.requested") {
        toast(`Nova aprovação pendente: ${payload.data?.title || ""}`, "amber");
      } else if (type === "workflow.notification") {
        toast(`[#${payload.data?.channel}] ${payload.data?.message || ""}`, payload.data?.severity === "critical" ? "rose" : "emerald");
      }

      if (["dashboard", "runs", "approvals"].includes(state.route)) {
        clearTimeout(state.refreshTimer);
        state.refreshTimer = setTimeout(() => renderActiveView(true), 220);
      } else if (state.route === "audit" && type === "audit.recorded") {
        clearTimeout(state.refreshTimer);
        state.refreshTimer = setTimeout(() => renderActiveView(true), 400);
      }
    },
  });
}

function navigate(routeId) {
  state.route = routeId;
  setDrawer(false);
  for (const [id, btn] of navButtons) btn.classList.toggle("active", id === routeId);
  const meta = NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === routeId) || { label: routeId, sub: "" };
  if (topTitleEl) topTitleEl.textContent = meta.label;
  if (topSubEl) topSubEl.textContent = meta.sub;
  renderActiveView();
}

function updateNavBadges(kpis) {
  if (!kpis) return;
  const total = (kpis.waitingApproval || 0) + (kpis.dlqOpen || 0);
  const b = badgeEls.approvals;
  if (b) {
    b.style.display = total > 0 ? "inline-block" : "none";
    b.textContent = String(total);
    b.classList.toggle("danger", (kpis.dlqOpen || 0) > 0 && (kpis.waitingApproval || 0) === 0);
  }
}

const sharedCtx = {
  refresh: () => renderActiveView(),
  navigate,
  openRun(runId) {
    state.selectedRunId = runId;
    state.selectedStepId = null;
    navigate("runs");
  },
  decideApproval(approvalId, decision) {
    const commentIn = el("input", { class: "input", placeholder: "Comentário para a trilha de auditoria (opcional)" });
    const { close } = openModal({
      title: decision === "approved" ? "Confirmar Aprovação" : "Confirmar Rejeição",
      body: el("div", { class: "field" }, el("label", { text: "Justificativa / Comentário" }), commentIn),
      footer: el(
        "div",
        { class: "btn-row" },
        el("button", { type: "button", class: "btn", text: "Cancelar", onClick: () => close() }),
        el("button", {
          type: "button",
          class: `btn ${decision === "approved" ? "btn-emerald" : "btn-danger"}`,
          text: decision === "approved" ? "✓ Aprovar e Retomar DAG" : "✕ Rejeitar Execução",
          onClick: async () => {
            try {
              await api("POST", `/api/v1/approvals/${approvalId}/decide`, { body: { decision, comment: commentIn.value } });
              toast(decision === "approved" ? "Aprovado! Pipeline retomado." : "Execução rejeitada.", decision === "approved" ? "emerald" : "amber");
              close();
              renderActiveView();
            } catch (e) {
              toast(e.message, "rose");
            }
          },
        })
      ),
    });
  },
};

let renderSeq = 0;
async function renderActiveView(silent = false) {
  if (!viewContainer || !state.session) return;
  const seq = ++renderSeq;
  if (!silent && viewContainer.children.length === 0) {
    viewContainer.appendChild(el("div", { class: "empty", text: "Carregando..." }));
  }
  try {
    if (state.route === "dashboard") await renderDashboard(viewContainer, seq);
    else if (state.route === "workflows") await renderWorkflows(viewContainer, seq);
    else if (state.route === "runs") await renderRuns(viewContainer, seq);
    else if (state.route === "approvals") await renderApprovalsView(viewContainer, state, sharedCtx);
    else if (state.route === "secrets") await renderSecretsView(viewContainer, state, sharedCtx);
    else if (state.route === "triggers") await renderTriggersView(viewContainer, state, sharedCtx);
    else if (state.route === "audit") await renderAuditView(viewContainer, state);
    else if (state.route === "iam") await renderIamView(viewContainer, state, sharedCtx);
    else if (state.route === "api") await renderApiExplorerView(viewContainer);
  } catch (err) {
    if (seq !== renderSeq) return;
    if (err.status === 401) {
      setToken("");
      state.session = null;
      renderLogin();
      return;
    }
    clear(viewContainer);
    viewContainer.appendChild(
      el("div", { class: "banner rose" }, el("div", {}, el("strong", { text: "Erro ao carregar visão" }), el("div", { class: "muted", text: err.message })))
    );
  }
}

// ==================== 1. COMMAND CENTER ====================

async function renderDashboard(root, seq) {
  const data = await api("GET", "/api/v1/dashboard");
  if (seq !== renderSeq) return;
  const k = data.kpis;
  updateNavBadges(k);

  clear(root);

  const kpiGrid = el(
    "div",
    { class: "grid grid-6" },
    el("div", { class: "kpi emerald" }, el("span", { class: "kpi-label", text: "Taxa de Sucesso" }), el("span", { class: "kpi-val", text: `${k.successRate}%` }), el("span", { class: "kpi-sub", text: `${k.runsSucceeded} ok · ${k.runsFailed} falha` })),
    el("div", { class: "kpi cyan" }, el("span", { class: "kpi-label", text: "Latência p50 / p95" }), el("span", { class: "kpi-val", text: fmtMs(k.p50Ms) }), el("span", { class: "kpi-sub", text: `p95: ${fmtMs(k.p95Ms)} · ${k.runsTotal} runs` })),
    el("div", { class: "kpi" }, el("span", { class: "kpi-label", text: "Workflows" }), el("span", { class: "kpi-val", text: k.workflowCount }), el("span", { class: "kpi-sub", text: `${k.webhookCount} webhook · ${k.activeSchedules} cron` })),
    el("div", { class: `kpi ${k.waitingApproval > 0 ? "amber" : ""}` }, el("span", { class: "kpi-label", text: "Aprovações" }), el("span", { class: "kpi-val", text: k.waitingApproval }), el("span", { class: "kpi-sub", text: "gates humanos pendentes" })),
    el("div", { class: `kpi ${k.dlqOpen > 0 ? "rose" : ""}` }, el("span", { class: "kpi-label", text: "DLQ Aberta" }), el("span", { class: "kpi-val", text: k.dlqOpen }), el("span", { class: "kpi-sub", text: "aguardando replay" })),
    el("div", { class: "kpi violet" }, el("span", { class: "kpi-label", text: "Vault KMS" }), el("span", { class: "kpi-val", text: k.secretCount }), el("span", { class: "kpi-sub", text: `audit #${k.auditTotal} blocos` }))
  );

  // Quick action bar
  const isDefaultTenant = state.session.tenant?.slug === "fris-black";
  const quickBar = canPerm("runs:execute")
    ? el(
        "div",
        { class: "banner" },
        el("div", {}, el("strong", { text: "Ações rápidas do Control Plane" }), el("div", { class: "muted", style: { fontSize: "12px" }, text: "Dispare um pipeline real e acompanhe os eventos SSE, Gantt e SHA-256 audit ledger ao vivo." })),
        el(
          "div",
          { class: "btn-row" },
          isDefaultTenant ? el("button", { type: "button", class: "btn btn-primary btn-sm", text: "▶ Onboarding Zero-Trust", onClick: () => quickTrigger("wf_zero_trust_onboard") }) : null,
          isDefaultTenant ? el("button", { type: "button", class: "btn btn-sm", text: "✓ Deploy c/ Aprovação", onClick: () => quickTrigger("wf_deploy_approval") }) : null,
          isDefaultTenant ? el("button", { type: "button", class: "btn btn-sm", text: "⚡ Chaos / Retry SOC", onClick: () => quickTrigger("wf_soc_resilience") }) : null,
          !isDefaultTenant ? el("button", { type: "button", class: "btn btn-primary btn-sm", text: "Abrir Workflows Studio →", onClick: () => navigate("workflows") }) : null,
          el("a", { class: "btn btn-sm btn-ghost", href: "./metrics", target: "_blank", rel: "noopener noreferrer", text: "Prometheus /metrics ↗" })
        )
      )
    : null;

  const chartBody = el("div", { class: "card-body" });
  renderLatencyChart(chartBody, data.series, (id) => sharedCtx.openRun(id));
  const chartCard = el("div", { class: "card" }, el("div", { class: "card-head" }, el("h3", { text: "Latência das Execuções Recentes" }), el("span", { class: "badge emerald", text: `p95 ${fmtMs(k.p95Ms)}` })), chartBody);

  const rt = data.runtime;
  const sysCard = el(
    "div",
    { class: "card" },
    el("div", { class: "card-head" }, el("h3", { text: "Runtime, KMS & Integridade" }), el("span", { class: "badge emerald", text: "ONLINE" })),
    el(
      "div",
      { class: "card-body" },
      el("div", { class: "kv-row" }, el("span", { class: "muted", text: "Engine / Concorrência" }), el("span", { class: "mono", text: `${rt.activeRuns} ativo(s) / máx ${rt.maxConcurrency}` })),
      el("div", { class: "kv-row" }, el("span", { class: "muted", text: "Clientes SSE" }), el("span", { class: "mono", text: String(rt.sseClients) })),
      el("div", { class: "kv-row" }, el("span", { class: "muted", text: "Memória RSS / Uptime" }), el("span", { class: "mono", text: `${rt.memoryMb} MB · ${fmtUptime(rt.uptimeSec)}` })),
      el("div", { class: "kv-row" }, el("span", { class: "muted", text: "Runtime / Banco" }), el("span", { class: "mono", text: `${rt.nodeVersion} · SQLite WAL` })),
      el("div", { class: "kv-row" }, el("span", { class: "muted", text: "KMS Fingerprint" }), el("span", { class: "mono", text: `${data.kms.keyId} · ${data.kms.fingerprint}` })),
      el(
        "div",
        { class: "kv-row" },
        el("span", { class: "muted", text: "Audit Chain HEAD" }),
        el("span", { class: "mono", style: { color: "var(--emerald)" }, text: data.auditHead ? `#${data.auditHead.seq} · ${data.auditHead.hash.slice(0, 12)}` : "—" })
      )
    )
  );

  // Recent Runs Table
  const recentCard = el(
    "div",
    { class: "card" },
    el("div", { class: "card-head" }, el("h3", { text: "Execuções Recentes" }), el("button", { type: "button", class: "btn btn-sm", text: "Ver todas →", onClick: () => navigate("runs") })),
    el(
      "div",
      { class: "card-body flush" },
      data.recentRuns.length === 0
        ? el("div", { class: "empty", text: "Sem execuções." })
        : el(
            "div",
            { class: "table-wrap" },
            el(
              "table",
              {},
              el("thead", {}, el("tr", {}, el("th", { text: "Status" }), el("th", { text: "Workflow" }), el("th", { text: "Trigger" }), el("th", { text: "Duração" }), el("th", { text: "Quando" }))),
              el(
                "tbody",
                {},
                data.recentRuns.slice(0, 8).map((r) =>
                  el(
                    "tr",
                    { class: "clickable", onClick: () => sharedCtx.openRun(r.id) },
                    el("td", {}, statusBadge(r.status)),
                    el("td", {}, el("strong", { text: r.workflow_name }), el("div", { class: "mono dim", style: { fontSize: "10.5px" }, text: r.id })),
                    el("td", {}, el("span", { class: "tag", text: r.trigger_type })),
                    el("td", { class: "mono muted", text: fmtMs(r.duration_ms) }),
                    el("td", { class: "mono dim", text: fmtDate(r.created_at) })
                  )
                )
              )
            )
          )
    )
  );

  // Live SSE Stream
  const streamBox = el(
    "div",
    { class: "stream-box" },
    state.events.length === 0
      ? el("div", { class: "dim", text: "// Aguardando eventos em tempo real via SSE... Dispare um workflow para assistir." })
      : state.events.slice(0, 30).map((ev) =>
          el(
            "div",
            { class: "stream-line" },
            el("span", { class: "stream-ts", text: ev.ts.slice(11, 23) }),
            el("span", { class: "stream-type", text: ev.type }),
            el("span", { class: "stream-msg", text: JSON.stringify(ev.data) })
          )
        )
  );
  const streamCard = el(
    "div",
    { class: "card" },
    el("div", { class: "card-head" }, el("h3", { text: "Telemetria SSE em Tempo Real" }), el("span", { class: `badge ${state.sseState === "live" ? "emerald" : ""}`, text: state.sseState === "live" ? "STREAM ATIVO" : "OFFLINE" })),
    streamBox
  );

  // Circuit Breakers
  const cbs = data.circuitBreakers || [];
  const cbCard = cbs.length > 0
    ? el(
        "div",
        { class: "card" },
        el(
          "div",
          { class: "card-head" },
          el("h3", { text: `Circuit Breakers (${cbs.length})` }),
          canPerm("runs:execute")
            ? el("button", {
                type: "button",
                class: "btn btn-sm",
                text: "Resetar todos",
                onClick: async () => {
                  await api("POST", "/api/v1/circuit-breakers/reset");
                  toast("Circuit breakers resetados.", "emerald");
                  renderActiveView();
                },
              })
            : null
        ),
        el(
          "div",
          { class: "card-body flush" },
          el(
            "div",
            { class: "table-wrap" },
            el(
              "table",
              {},
              el("thead", {}, el("tr", {}, el("th", { text: "Endpoint / Chave" }), el("th", { text: "Estado" }), el("th", { text: "Falhas" }), el("th", { text: "Sucessos" }), el("th", { text: "Último erro" }))),
              el(
                "tbody",
                {},
                cbs.map((b) =>
                  el("tr", {}, el("td", { class: "mono", text: b.key }), el("td", {}, statusBadge(b.state)), el("td", { class: "mono", text: b.failures }), el("td", { class: "mono", text: b.successes }), el("td", { class: "muted", text: b.lastError || "—" }))
                )
              )
            )
          )
        )
      )
    : null;

  root.append(kpiGrid, quickBar, el("div", { class: "grid grid-dash" }, chartCard, sysCard), el("div", { class: "grid grid-dash" }, recentCard, streamCard), cbCard);
}

async function quickTrigger(workflowId) {
  try {
    const run = await api("POST", `/api/v1/workflows/${workflowId}/runs`, { body: { input: {} } });
    toast(`Execução iniciada: ${run.id}`, "emerald");
    sharedCtx.openRun(run.id);
  } catch (e) {
    toast(e.message, "rose");
  }
}

// ==================== 2. WORKFLOWS STUDIO ====================

async function renderWorkflows(root, seq) {
  const { items } = await api("GET", "/api/v1/workflows");
  if (seq !== renderSeq) return;
  if (!state.selectedWorkflowId && items.length > 0) state.selectedWorkflowId = items[0].id;
  if (state.selectedWorkflowId && !items.some((w) => w.id === state.selectedWorkflowId)) {
    state.selectedWorkflowId = items[0]?.id || null;
  }

  let detail = null;
  if (state.selectedWorkflowId) {
    detail = await api("GET", `/api/v1/workflows/${state.selectedWorkflowId}`);
    if (seq !== renderSeq) return;
  }

  clear(root);
  const canWrite = canPerm("workflows:write");
  const canExec = canPerm("runs:execute");

  const leftCol = el(
    "div",
    { style: { display: "flex", flexDirection: "column", gap: "10px" } },
    el(
      "div",
      { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
      el("strong", { text: `Pipelines (${items.length})` }),
      canWrite ? el("button", { type: "button", class: "btn btn-sm btn-primary", text: "+ Novo", onClick: openCreateWorkflowModal }) : null
    ),
    el(
      "div",
      { class: "wf-list" },
      items.length === 0
        ? el("div", { class: "empty card", text: "Nenhum workflow neste tenant." })
        : items.map((w) =>
            el(
              "div",
              {
                class: `wf-card ${w.id === state.selectedWorkflowId ? "active" : ""}`,
                onClick: () => {
                  state.selectedWorkflowId = w.id;
                  state.selectedNodeId = null;
                  renderActiveView();
                },
              },
              el("div", { class: "wf-card-top" }, el("strong", { text: w.name }), el("span", { class: "badge cyan", text: `v${w.currentVersion}` })),
              el("p", { text: w.description || w.slug }),
              el(
                "div",
                { class: "wf-card-meta" },
                el("span", { class: "mono", text: `${w.nodeCount} nós` }),
                el("span", { text: "·" }),
                el("span", { class: "mono", text: `${w.totalRuns} runs` }),
                w.lastStatus ? statusBadge(w.lastStatus) : null
              )
            )
          )
    )
  );

  let rightCol;
  if (!detail) {
    rightCol = el("div", { class: "card empty", text: "Selecione ou crie um workflow." });
  } else {
    const workingDef = JSON.parse(JSON.stringify(detail.definition));
    const saveLayoutBtn = el("button", {
      type: "button",
      class: "btn btn-emerald btn-sm",
      style: { display: "none" },
      text: "Salvar layout",
      onClick: async () => {
        try {
          const r = await api("PUT", `/api/v1/workflows/${detail.id}`, { body: { definition: workingDef, changelog: "Ajuste visual de layout do DAG" } });
          toast(`Layout salvo como v${r.currentVersion}!`, "emerald");
          renderActiveView();
        } catch (e) {
          toast(e.message, "rose");
        }
      },
    });
    const tabBody = el("div", {});

    function drawTab() {
      clear(tabBody);
      if (state.workflowTab === "graph") {
        const canvasHost = el("div", {});
        const inspectorHost = el("div", { class: "card-body", style: { borderTop: "1px solid var(--border)" } });

        function renderNodeInspector(node) {
          clear(inspectorHost);
          if (!node) {
            inspectorHost.appendChild(el("div", { class: "muted", text: "Clique em qualquer nó do grafo acima para inspecionar sua configuração, dependências e política de retry." }));
            return;
          }
          inspectorHost.append(
            el(
              "div",
              { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", flexWrap: "wrap", gap: "8px" } },
              el("div", {}, el("strong", { text: node.name }), el("span", { class: "mono muted", style: { marginLeft: "8px" }, text: `id: ${node.id} · type: ${node.type}` })),
              el("span", { class: "badge", text: `retry ×${node.retry?.maxAttempts ?? 1} · deps: ${(node.dependsOn || []).join(", ") || "raiz"}` })
            ),
            el("pre", { class: "code-box", text: JSON.stringify({ config: node.config, when: node.when, retry: node.retry }, null, 2) })
          );
        }

        renderDagCanvas(canvasHost, {
          definition: workingDef,
          selectedNodeId: state.selectedNodeId,
          draggable: canWrite,
          onSelectNode(n) {
            state.selectedNodeId = n.id;
            renderNodeInspector(n);
          },
          onNodeMoved(id, pos) {
            const target = workingDef.nodes.find((x) => x.id === id);
            if (target) {
              target.position = pos;
              saveLayoutBtn.style.display = "inline-flex";
            }
          },
        });
        renderNodeInspector(workingDef.nodes.find((n) => n.id === state.selectedNodeId) || workingDef.nodes[0]);
        tabBody.append(canvasHost, inspectorHost);
      } else if (state.workflowTab === "json") {
        const changelogIn = el("input", { class: "input", placeholder: "Resumo da alteração (ex.: aumenta retry para 5x)" });
        const jsonArea = el("textarea", { class: "textarea code", style: { minHeight: "380px" } });
        jsonArea.value = JSON.stringify(workingDef, null, 2);
        const errBox = el("div", { style: { color: "var(--rose)", fontSize: "12px", marginTop: "8px" } });
        tabBody.appendChild(
          el(
            "div",
            { class: "card-body" },
            el("div", { class: "field" }, el("label", { text: "Changelog da nova versão imutável" }), changelogIn),
            el("div", { class: "field" }, el("label", { text: "Definição DAG (JSON — validada por algoritmo de Kahn)" }), jsonArea),
            errBox,
            el(
              "div",
              { class: "btn-row", style: { marginTop: "10px" } },
              canWrite
                ? el("button", {
                    type: "button",
                    class: "btn btn-primary",
                    text: `Publicar v${detail.currentVersion + 1}`,
                    onClick: async () => {
                      errBox.textContent = "";
                      try {
                        const parsed = JSON.parse(jsonArea.value);
                        const r = await api("PUT", `/api/v1/workflows/${detail.id}`, { body: { definition: parsed, changelog: changelogIn.value } });
                        toast(`Versão v${r.currentVersion} publicada!`, "emerald");
                        renderActiveView();
                      } catch (e) {
                        errBox.textContent = e.details ? `${e.message}: ${e.details.join(" | ")}` : e.message;
                      }
                    },
                  })
                : null,
              el("button", { type: "button", class: "btn", text: "Copiar JSON", onClick: () => copyText(jsonArea.value) })
            )
          )
        );
      } else if (state.workflowTab === "versions") {
        tabBody.appendChild(
          el(
            "div",
            { class: "table-wrap" },
            el(
              "table",
              {},
              el("thead", {}, el("tr", {}, el("th", { text: "Versão" }), el("th", { text: "Changelog" }), el("th", { text: "Checksum" }), el("th", { text: "Autor / Data" }), el("th", { text: "Ação" }))),
              el(
                "tbody",
                {},
                (detail.versions || []).map((v) =>
                  el(
                    "tr",
                    {},
                    el("td", {}, el("strong", { class: "mono", text: `v${v.version}` }), v.version === detail.currentVersion ? el("span", { class: "badge emerald", style: { marginLeft: "6px" }, text: "ATIVA" }) : null),
                    el("td", { text: v.changelog || "—" }),
                    el("td", { class: "mono muted", text: v.checksum }),
                    el("td", { class: "muted", style: { fontSize: "11.5px" }, text: `${v.created_by} · ${fmtDate(v.created_at)}` }),
                    el(
                      "td",
                      {},
                      v.version !== detail.currentVersion && canWrite
                        ? el("button", {
                            type: "button",
                            class: "btn btn-sm",
                            text: "Rollback",
                            onClick: async () => {
                              await api("POST", `/api/v1/workflows/${detail.id}/rollback`, { body: { version: v.version } });
                              toast(`Revertido para v${v.version}!`, "amber");
                              renderActiveView();
                            },
                          })
                        : el("span", { class: "dim", text: "—" })
                    )
                  )
                )
              )
            )
          )
        );
      }
    }

    const tabsBar = el(
      "div",
      { class: "tabs" },
      [
        ["graph", "Grafo DAG Visual"],
        ["json", "Editor JSON"],
        ["versions", `Versões (${detail.versions?.length || 1})`],
      ].map(([id, label]) =>
        el("button", {
          type: "button",
          class: `tab ${state.workflowTab === id ? "active" : ""}`,
          text: label,
          onClick: () => {
            state.workflowTab = id;
            tabsBar.querySelectorAll(".tab").forEach((b, i) => b.classList.toggle("active", ["graph", "json", "versions"][i] === id));
            drawTab();
          },
        })
      )
    );

    drawTab();

    rightCol = el(
      "div",
      { class: "card" },
      el(
        "div",
        { class: "card-head" },
        el(
          "div",
          {},
          el("h3", { text: detail.name }),
          el("div", { class: "mono dim", style: { fontSize: "11px" }, text: `${detail.slug} · ${detail.id} · v${detail.currentVersion}` })
        ),
        el(
          "div",
          { class: "btn-row" },
          saveLayoutBtn,
          canExec ? el("button", { type: "button", class: "btn btn-primary btn-sm", text: "▶ Executar...", onClick: () => openTriggerModal(detail) }) : null,
          canPerm("workflows:delete")
            ? el("button", {
                type: "button",
                class: "btn btn-danger btn-sm",
                text: "Excluir",
                onClick: async () => {
                  await api("DELETE", `/api/v1/workflows/${detail.id}`);
                  toast("Workflow removido.");
                  state.selectedWorkflowId = null;
                  renderActiveView();
                },
              })
            : null
        )
      ),
      tabsBar,
      tabBody
    );
  }

  root.appendChild(el("div", { class: "grid grid-split" }, leftCol, rightCol));
}

function openTriggerModal(workflow) {
  const inputArea = el("textarea", { class: "textarea code", style: { minHeight: "160px" } });
  inputArea.value = JSON.stringify(workflow.definition?.defaultInput || {}, null, 2);
  const idemIn = el("input", { class: "input mono", placeholder: "Opcional (evita execução duplicada)" });
  const { close } = openModal({
    title: `Executar · ${workflow.name}`,
    body: el(
      "div",
      {},
      el("div", { class: "field" }, el("label", { text: "Payload JSON de entrada" }), inputArea),
      el("div", { class: "field" }, el("label", { text: "Idempotency-Key (opcional)" }), idemIn)
    ),
    footer: el(
      "div",
      { class: "btn-row" },
      el("button", { type: "button", class: "btn", text: "Cancelar", onClick: () => close() }),
      el("button", {
        type: "button",
        class: "btn btn-primary",
        text: "▶ Disparar Execução",
        onClick: async () => {
          try {
            const parsed = JSON.parse(inputArea.value || "{}");
            const headers = idemIn.value.trim() ? { "idempotency-key": idemIn.value.trim() } : {};
            const run = await api("POST", `/api/v1/workflows/${workflow.id}/runs`, { body: { input: parsed }, headers });
            toast(`Run iniciado: ${run.id}`, "emerald");
            close();
            sharedCtx.openRun(run.id);
          } catch (e) {
            toast(e.message, "rose");
          }
        },
      })
    ),
  });
}

function openCreateWorkflowModal() {
  const nameIn = el("input", { class: "input", placeholder: "Auditoria de Faturas" });
  const slugIn = el("input", { class: "input mono", placeholder: "auditoria-faturas" });
  const descIn = el("input", { class: "input", placeholder: "Pipeline automatizado..." });
  const starter = {
    defaultInput: { amount: 1500, currency: "BRL", customer: "ACME" },
    nodes: [
      { id: "enrich", name: "Calcular Taxa", type: "transform", dependsOn: [], config: { expression: "({ ...input, fee: round(input.amount * 0.029, 2), net: round(input.amount * 0.971, 2) })" } },
      { id: "hash", name: "Gerar Comprovante SHA-256", type: "crypto", dependsOn: ["enrich"], config: { operation: "sha256", data: "{{input.customer}}:{{steps.enrich.output.net}}" } },
      { id: "done", name: "Notificar Financeiro", type: "notify", dependsOn: ["hash"], config: { channel: "finance", severity: "info", message: "Fatura {{input.customer}} processada: líquido {{steps.enrich.output.net}}" } },
    ],
  };
  const defArea = el("textarea", { class: "textarea code", style: { minHeight: "220px" } });
  defArea.value = JSON.stringify(starter, null, 2);

  const { close } = openModal({
    title: "Novo Workflow DAG",
    wide: true,
    body: el(
      "div",
      {},
      el("div", { class: "grid grid-2" }, el("div", { class: "field" }, el("label", { text: "Nome" }), nameIn), el("div", { class: "field" }, el("label", { text: "Slug" }), slugIn)),
      el("div", { class: "field" }, el("label", { text: "Descrição" }), descIn),
      el("div", { class: "field" }, el("label", { text: "Definição DAG (JSON)" }), defArea)
    ),
    footer: el(
      "div",
      { class: "btn-row" },
      el("button", { type: "button", class: "btn", text: "Cancelar", onClick: () => close() }),
      el("button", {
        type: "button",
        class: "btn btn-primary",
        text: "Validar & Criar",
        onClick: async () => {
          try {
            const definition = JSON.parse(defArea.value);
            const res = await api("POST", "/api/v1/workflows", { body: { name: nameIn.value, slug: slugIn.value, description: descIn.value, definition } });
            toast(`Workflow '${res.slug}' criado!`, "emerald");
            state.selectedWorkflowId = res.id;
            close();
            renderActiveView();
          } catch (e) {
            toast(e.details ? `${e.message}: ${e.details[0]}` : e.message, "rose");
          }
        },
      })
    ),
  });
}

// ==================== 3. EXECUTIONS & REPLAY ====================

async function renderRuns(root, seq) {
  const qs = state.runFilter ? `?status=${encodeURIComponent(state.runFilter)}&limit=60` : "?limit=60";
  const { items } = await api("GET", `/api/v1/runs${qs}`);
  if (seq !== renderSeq) return;
  if (!state.selectedRunId && items.length > 0) state.selectedRunId = items[0].id;

  let detail = null;
  if (state.selectedRunId) {
    try {
      detail = await api("GET", `/api/v1/runs/${state.selectedRunId}`);
    } catch {
      state.selectedRunId = items[0]?.id || null;
      if (state.selectedRunId) detail = await api("GET", `/api/v1/runs/${state.selectedRunId}`);
    }
    if (seq !== renderSeq) return;
  }

  clear(root);

  const filters = [
    ["", "Todas"],
    ["succeeded", "Sucesso"],
    ["running", "Ativas"],
    ["waiting_approval", "Aprovação"],
    ["failed", "Falhas"],
    ["cancelled", "Canceladas"],
  ];

  const listCard = el(
    "div",
    { class: "card" },
    el(
      "div",
      { class: "card-head" },
      el("h3", { text: `Execuções (${items.length})` }),
      el("button", { type: "button", class: "btn btn-sm", text: "↻", title: "Atualizar", onClick: () => renderActiveView() })
    ),
    el(
      "div",
      { class: "card-body", style: { paddingBottom: "8px" } },
      el(
        "div",
        { class: "btn-row", style: { marginBottom: "10px" } },
        filters.map(([val, lbl]) =>
          el("button", {
            type: "button",
            class: `btn btn-sm ${state.runFilter === val ? "btn-primary" : ""}`,
            text: lbl,
            onClick: () => {
              state.runFilter = val;
              renderActiveView();
            },
          })
        )
      )
    ),
    el(
      "div",
      { style: { maxHeight: "580px", overflowY: "auto" } },
      items.length === 0
        ? el("div", { class: "empty", text: "Nenhuma execução." })
        : el(
            "table",
            {},
            el(
              "tbody",
              {},
              items.map((r) =>
                el(
                  "tr",
                  {
                    class: `clickable ${r.id === state.selectedRunId ? "selected" : ""}`,
                    onClick: () => {
                      state.selectedRunId = r.id;
                      state.selectedStepId = null;
                      renderActiveView();
                    },
                  },
                  el(
                    "td",
                    {},
                    el("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px" } }, statusBadge(r.status), el("span", { class: "mono dim", style: { fontSize: "10.5px" }, text: fmtMs(r.duration_ms) })),
                    el("div", { style: { fontWeight: "600", fontSize: "12px", marginTop: "4px" }, text: r.workflow_name }),
                    el("div", { class: "mono dim", style: { fontSize: "10px" }, text: `${r.id} · ${fmtDate(r.created_at)}` })
                  )
                )
              )
            )
          )
    )
  );

  let rightCol;
  if (!detail) {
    rightCol = el("div", { class: "card empty", text: "Selecione uma execução para inspecionar." });
  } else {
    const stepMap = new Map(detail.steps.map((s) => [s.nodeId, s]));
    if (!state.selectedStepId || !stepMap.has(state.selectedStepId)) {
      state.selectedStepId = detail.steps.find((s) => ["failed", "waiting_approval", "running"].includes(s.status))?.nodeId || detail.steps[0]?.nodeId;
    }

    const pendingApr = (detail.approvals || []).find((a) => a.status === "pending");
    const aprBanner = pendingApr
      ? el(
          "div",
          { class: "banner amber", style: { margin: "12px 15px 0" } },
          el("div", {}, el("strong", { text: `Aguardando aprovação: ${pendingApr.title}` }), el("div", { class: "muted", style: { fontSize: "12px" }, text: pendingApr.instructions })),
          canPerm("approvals:decide")
            ? el(
                "div",
                { class: "btn-row" },
                el("button", { type: "button", class: "btn btn-sm btn-emerald", text: "✓ Aprovar", onClick: () => sharedCtx.decideApproval(pendingApr.id, "approved") }),
                el("button", { type: "button", class: "btn btn-sm btn-danger", text: "✕ Rejeitar", onClick: () => sharedCtx.decideApproval(pendingApr.id, "rejected") })
              )
            : null
        )
      : null;

    const dagHost = el("div", {});
    const ganttHost = el("div", { class: "card-body" });
    const stepDetailHost = el("div", { class: "card-body", style: { borderTop: "1px solid var(--border)" } });

    function drawStepInspector() {
      renderDagCanvas(dagHost, {
        definition: detail.definition,
        stepMap,
        selectedNodeId: state.selectedStepId,
        compact: true,
        onSelectNode: (n) => {
          state.selectedStepId = n.id;
          drawStepInspector();
        },
      });
      renderGantt(ganttHost, detail, state.selectedStepId, (nid) => {
        state.selectedStepId = nid;
        drawStepInspector();
      });

      clear(stepDetailHost);
      const st = stepMap.get(state.selectedStepId);
      if (!st) return;
      const logLines = (st.logs || []).map((l) => `[${(l.ts || "").slice(11, 23)}] ${l.level.toUpperCase().padEnd(5)} ${l.msg}`).join("\n");
      stepDetailHost.append(
        el(
          "div",
          { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px", flexWrap: "wrap", gap: "8px" } },
          el("div", { style: { display: "flex", alignItems: "center", gap: "8px" } }, el("strong", { text: st.nodeName }), statusBadge(st.status), el("span", { class: "mono dim", text: `${st.nodeId} · ${st.nodeType} · tentativa ${st.attempt}/${st.maxAttempts}` })),
          el("span", { class: "mono muted", text: fmtMs(st.durationMs) })
        ),
        st.error ? el("div", { class: "banner rose", style: { marginBottom: "10px", padding: "8px 12px" }, text: `${st.error.code || "ERROR"}: ${st.error.message}` }) : null,
        el(
          "div",
          { class: "grid grid-2" },
          el("div", {}, el("div", { class: "muted", style: { fontSize: "11px", fontWeight: "700", marginBottom: "4px" }, text: "INPUT (SECRETS REDIGIDOS)" }), el("pre", { class: "code-box", text: JSON.stringify(st.input, null, 2) })),
          el("div", {}, el("div", { class: "muted", style: { fontSize: "11px", fontWeight: "700", marginBottom: "4px" }, text: "OUTPUT" }), el("pre", { class: "code-box", text: JSON.stringify(st.output, null, 2) }))
        ),
        el("div", { style: { marginTop: "10px" } }, el("div", { class: "muted", style: { fontSize: "11px", fontWeight: "700", marginBottom: "4px" }, text: "LOGS ESTRUTURADOS" }), el("pre", { class: "code-box", text: logLines || "// Sem logs." }))
      );
    }

    drawStepInspector();

    const canReplay = canPerm("runs:replay") && !["queued", "running"].includes(detail.status);
    const canCancel = canPerm("runs:cancel") && ["queued", "running", "waiting_approval"].includes(detail.status);

    rightCol = el(
      "div",
      { style: { display: "flex", flexDirection: "column", gap: "14px" } },
      el(
        "div",
        { class: "card" },
        el(
          "div",
          { class: "card-head" },
          el(
            "div",
            {},
            el("div", { style: { display: "flex", alignItems: "center", gap: "8px" } }, el("h3", { text: detail.workflowName }), statusBadge(detail.status), el("span", { class: "tag", text: `v${detail.workflowVersion}` })),
            el("div", { class: "mono dim", style: { fontSize: "11px", marginTop: "2px" }, text: `${detail.id} · trigger: ${detail.triggerType} · por ${detail.triggeredBy} · ${fmtMs(detail.durationMs)}${detail.parentRunId ? ` · replay de ${detail.parentRunId}` : ""}` })
          ),
          el(
            "div",
            { class: "btn-row" },
            canReplay
              ? el("button", {
                  type: "button",
                  class: "btn btn-sm btn-primary",
                  text: "↻ Replay",
                  onClick: async () => {
                    try {
                      const r = await api("POST", `/api/v1/runs/${detail.id}/replay`, {});
                      toast(`Replay iniciado: ${r.id}`, "emerald");
                      sharedCtx.openRun(r.id);
                    } catch (e) {
                      toast(e.message, "rose");
                    }
                  },
                })
              : null,
            canCancel
              ? el("button", {
                  type: "button",
                  class: "btn btn-sm btn-danger",
                  text: "■ Cancelar",
                  onClick: async () => {
                    await api("POST", `/api/v1/runs/${detail.id}/cancel`);
                    toast("Execução cancelada.", "amber");
                    renderActiveView();
                  },
                })
              : null
          )
        ),
        aprBanner,
        dagHost,
        el("div", { class: "card-head" }, el("h3", { text: "Timeline Gantt (Waterfall)" })),
        ganttHost,
        stepDetailHost
      )
    );
  }

  root.appendChild(el("div", { class: "grid grid-split" }, listCard, rightCol));
}

// ==================== COMMAND PALETTE ====================

function openCommandPalette() {
  const input = el("input", { class: "input", placeholder: "Ir para página ou executar ação..." });
  const list = el("div", { class: "cmd-list" });
  const actions = [
    ...NAV_GROUPS.flatMap((g) => g.items.map((i) => ({ label: `Ir para ${i.label}`, hint: i.sub, run: () => navigate(i.id) }))),
    { label: "Alternar tema claro / escuro", hint: "Aparência", run: toggleTheme },
    ...(canPerm("runs:execute")
      ? [
          { label: "Executar: Onboarding Zero-Trust", hint: "Workflow", run: () => quickTrigger("wf_zero_trust_onboard") },
          { label: "Executar: Deploy c/ Aprovação Humana", hint: "Workflow", run: () => quickTrigger("wf_deploy_approval") },
          { label: "Executar: Triagem SOC & Chaos/Retry", hint: "Workflow", run: () => quickTrigger("wf_soc_resilience") },
        ]
      : []),
  ];

  const { close } = openModal({
    title: "Command Palette (Ctrl + K)",
    body: el("div", {}, input, list),
  });

  function render() {
    clear(list);
    const q = input.value.trim().toLowerCase();
    for (const a of actions.filter((x) => !q || x.label.toLowerCase().includes(q) || x.hint.toLowerCase().includes(q))) {
      list.appendChild(
        el(
          "button",
          {
            type: "button",
            class: "cmd-item",
            onClick: () => {
              close();
              a.run();
            },
          },
          el("span", { text: a.label }),
          el("span", { class: "dim", style: { fontSize: "11px" }, text: a.hint })
        )
      );
    }
  }
  input.addEventListener("input", render);
  render();
  setTimeout(() => input.focus(), 20);
}

boot();
