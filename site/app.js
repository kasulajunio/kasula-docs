(function () {
  "use strict";

  const DATA = window.KASULA_DATA;
  const STORAGE_ACTIONS = "kasula_hub_actions_v1";
  const STORAGE_ALERTS = "kasula_hub_alerts_v1";
  const STORAGE_THEME = "kasula_hub_theme_v1";

  const GROUP_ORDER = { D: 0, C: 1, B: 2, A: 3 };
  const GROUP_META = {
    D: { label: "Principal", cls: "badge-mint" },
    C: { label: "Demo", cls: "" },
    B: { label: "Revisar", cls: "badge-amber" },
    A: { label: "Apagar", cls: "badge-danger" }
  };

  const PRESETS = {
    web: {
      name: "Fris Notas",
      summary: "Bloco de notas leve e offline-first feito para capturar ideias rápidas no celular.",
      stack: "HTML, CSS e JavaScript puro (offline-first)",
      mvp: "Criar, editar e buscar notas instantaneamente\nSalvar tudo no navegador (localStorage)\nExportar e importar backup em JSON",
      out: "Login ou backend pago\nEditor rico complexo\nSincronização em nuvem na v0.1"
    },
    game: {
      name: "Pulso Orbital",
      summary: "Jogo arcade 2D de reflexo rápido para navegador e celular, jogável com um toque.",
      stack: "HTML5 Canvas, CSS e JavaScript puro",
      mvp: "Loop jogável em 60 FPS com toque e teclado\nPontuação atual e recorde salvo localmente\nTela inicial e reinício imediato",
      out: "Multiplayer online\nLoja de skins ou anúncios\nCampanha longa na v0.1"
    },
    termux: {
      name: "Termux Guard",
      summary: "CLI em Python para checar permissões, backups e saúde do ambiente Termux em segundos.",
      stack: "Python 3 (biblioteca padrão) + Bash",
      mvp: "Diagnóstico rápido de armazenamento e pacotes\nBackup compactado de pastas escolhidas\nSaída clara e colorida no terminal",
      out: "Interface gráfica\nEnvio automático para servidores externos\nDependências pesadas compiladas"
    },
    android: {
      name: "Zero Dois Mini",
      summary: "Aplicativo Android leve e focado em velocidade para uso diário sem distrações.",
      stack: "Kotlin / Android nativo",
      mvp: "Tela principal rápida com navegação por 2 abas\nPersistência local com SQLite/Room\nAPK leve pronto para teste em aparelho real",
      out: "Anúncios ou rastreadores\nCadastro obrigatório\nIntegração com serviços pagos"
    }
  };

  const state = {
    repos: DATA.repos.map((r) => ({ ...r, topics: [...r.topics] })),
    actions: loadJson(STORAGE_ACTIONS, {}),
    doneAlerts: loadJson(STORAGE_ALERTS, {}),
    tab: "projetos",
    group: "all",
    area: "all",
    sort: "recent",
    query: "",
    cmdMode: "meta",
    npOut: "readme"
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignora em navegação privada com storage bloqueado.
    }
  }

  function safeUrl(url) {
    if (typeof url !== "string" || !url.trim()) return "";
    try {
      const parsed = new URL(url.trim());
      return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : "";
    } catch {
      return "";
    }
  }

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === "class") node.className = v;
        else if (k === "text") node.textContent = String(v);
        else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? "" : String(v));
      }
    }
    for (const child of children) {
      if (child === null || child === undefined || child === false) continue;
      node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
    }
    return node;
  }

  function shQuote(str) {
    return "'" + String(str).replace(/'/g, "'\"'\"'") + "'";
  }

  function slugify(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "novo-projeto";
  }

  function formatKb(kb) {
    if (!kb || kb <= 0) return "0 KB";
    if (kb >= 1024) return (kb / 1024).toFixed(1).replace(".", ",") + " MB";
    return kb + " KB";
  }

  function formatDate(iso) {
    if (!iso) return "—";
    const parts = String(iso).slice(0, 10).split("-");
    if (parts.length !== 3) return iso;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function getAction(repo) {
    return state.actions[repo.name] || repo.defaultAction || "keep";
  }

  let toastTimer = null;
  function showToast(msg) {
    const node = $("#toast");
    node.textContent = msg;
    node.classList.add("is-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove("is-show"), 2200);
  }

  async function copyText(text, label) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        showToast(label || "Copiado para a área de transferência");
        return;
      }
    } catch {
      // Fallback abaixo.
    }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try {
      document.execCommand("copy");
      showToast(label || "Copiado!");
    } catch {
      showToast("Não foi possível copiar automaticamente");
    } finally {
      document.body.removeChild(ta);
    }
  }

  function downloadFile(filename, content) {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Arquivo ${filename} baixado`);
  }

  // Tema
  function applyTheme(theme) {
    if (theme === "light") {
      document.documentElement.setAttribute("data-theme", "light");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
  }

  function initTheme() {
    const saved = loadJson(STORAGE_THEME, "dark");
    applyTheme(saved);
    $("#btn-theme").addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
      applyTheme(next);
      saveJson(STORAGE_THEME, next);
    });
  }

  // Abas principais
  function setTab(tabId) {
    state.tab = tabId;
    $$(".tab-btn").forEach((btn) => {
      btn.setAttribute("aria-selected", String(btn.dataset.tab === tabId));
    });
    $$(".panel").forEach((panel) => {
      panel.classList.toggle("is-active", panel.id === `panel-${tabId}`);
    });
    if (tabId === "faxina") renderCommands();
  }

  // KPIs
  function renderStats() {
    const total = state.repos.length;
    const countD = state.repos.filter((r) => r.group === "D").length;
    const countC = state.repos.filter((r) => r.group === "C").length;
    const countB = state.repos.filter((r) => r.group === "B").length;
    const countA = state.repos.filter((r) => r.group === "A").length;
    const pages = state.repos.filter((r) => Boolean(r.pagesUrl)).length;
    const alerts = state.repos.filter((r) => Boolean(r.alert)).length;
    const pins = state.repos.filter((r) => Boolean(r.pin)).length;
    const arch = state.repos.filter((r) => getAction(r) === "archive").length;
    const del = state.repos.filter((r) => getAction(r) === "delete").length;
    const openAlerts = DATA.alerts.filter((a) => !state.doneAlerts[a.id]).length;

    $("#kpi-total").textContent = String(total);
    $("#kpi-main").textContent = String(countD);
    $("#kpi-pages").textContent = String(pages);
    $("#kpi-archive").textContent = String(arch);
    $("#kpi-delete").textContent = String(del);
    $("#count-tab-projetos").textContent = String(total);
    $("#count-tab-alerts").textContent = String(openAlerts);

    $("#chip-all").textContent = `Todos (${total})`;
    $("#chip-D").textContent = `Principais (${countD})`;
    $("#chip-C").textContent = `Demos (${countC})`;
    $("#chip-B").textContent = `Revisar (${countB})`;
    $("#chip-A").textContent = `Prontos p/ apagar (${countA})`;
    $("#chip-pages").textContent = `Online no Pages (${pages})`;
    $("#chip-alerts").textContent = `Com alerta (${alerts})`;
    $("#chip-pin").textContent = `Sugeridos p/ fixar (${pins})`;
  }

  // Filtro e renderização de cards
  function getFilteredRepos() {
    const q = state.query.trim().toLowerCase();
    return state.repos
      .filter((r) => {
        if (state.group === "pages") return Boolean(r.pagesUrl);
        if (state.group === "alerts") return Boolean(r.alert);
        if (state.group === "pin") return Boolean(r.pin);
        if (state.group === "archive-sel") return getAction(r) === "archive";
        if (state.group === "delete-sel") return getAction(r) === "delete";
        if (state.group !== "all") return r.group === state.group;
        return true;
      })
      .filter((r) => (state.area === "all" ? true : r.area === state.area))
      .filter((r) => {
        if (!q) return true;
        const haystack = [
          r.name,
          r.desc,
          r.suggestedDesc || "",
          r.lang,
          r.note || "",
          r.alert || "",
          ...(r.topics || [])
        ].join(" ").toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => {
        if (state.sort === "name") return a.name.localeCompare(b.name, "pt-BR");
        if (state.sort === "size") return (b.kb || 0) - (a.kb || 0);
        if (state.sort === "group") {
          const diff = (GROUP_ORDER[a.group] ?? 9) - (GROUP_ORDER[b.group] ?? 9);
          return diff !== 0 ? diff : b.pushedAt.localeCompare(a.pushedAt);
        }
        return b.pushedAt.localeCompare(a.pushedAt);
      });
  }

  function renderRepos() {
    const grid = $("#repo-grid");
    const list = getFilteredRepos();
    grid.textContent = "";

    $("#results-count").textContent = `Mostrando ${list.length} de ${state.repos.length} repositórios`;

    if (list.length === 0) {
      grid.appendChild(
        el("div", { class: "empty-state", style: "grid-column: 1 / -1;" },
          el("p", { text: "Nenhum repositório encontrado com esses filtros." }),
          el("button", {
            type: "button",
            class: "btn btn-sm",
            text: "Limpar filtros",
            onclick: () => {
              state.group = "all";
              state.area = "all";
              state.query = "";
              $("#search-input").value = "";
              $("#area-select").value = "all";
              syncGroupChips();
              renderRepos();
            }
          })
        )
      );
      return;
    }

    const frag = document.createDocumentFragment();
    for (const r of list) {
      const action = getAction(r);
      const gm = GROUP_META[r.group] || { label: r.group, cls: "" };
      const repoUrl = safeUrl(r.htmlUrl || `https://github.com/${DATA.owner}/${encodeURIComponent(r.name)}`);
      const liveUrl = safeUrl(r.pagesUrl);

      const badges = el("div", { class: "badges" });
      badges.appendChild(el("span", { class: `badge ${gm.cls}`, text: gm.label }));
      if (r.pin) badges.appendChild(el("span", { class: "badge badge-mint", text: "Fixar" }));
      if (r.isEmpty) badges.appendChild(el("span", { class: "badge badge-danger", text: "Vazio" }));
      if (r.isFork) badges.appendChild(el("span", { class: "badge", text: "Fork" }));
      if (r.isArchived) badges.appendChild(el("span", { class: "badge badge-amber", text: "Arquivado" }));
      if (r.stars > 0) badges.appendChild(el("span", { class: "badge badge-amber", text: `★ ${r.stars}` }));

      const card = el("article", { class: "repo-card", "data-action": action });

      card.appendChild(
        el("div", { class: "repo-head" },
          el("a", {
            class: "repo-title",
            href: repoUrl,
            target: "_blank",
            rel: "noopener noreferrer",
            text: r.name
          }),
          badges
        )
      );

      const displayDesc = r.desc || r.suggestedDesc || "Sem descrição cadastrada no GitHub.";
      card.appendChild(el("p", { class: "repo-desc", text: displayDesc }));

      if (r.alert) {
        card.appendChild(el("div", { class: "repo-alert", text: `Atenção: ${r.alert}` }));
      } else if (r.note) {
        card.appendChild(el("div", { class: "repo-note", text: r.note }));
      }

      if (r.topics && r.topics.length > 0) {
        const tWrap = el("div", { class: "repo-topics" });
        r.topics.slice(0, 5).forEach((t) => {
          tWrap.appendChild(el("span", { class: "topic-tag", text: t }));
        });
        card.appendChild(tWrap);
      }

      card.appendChild(
        el("div", { class: "repo-meta" },
          el("span", { text: r.lang || "—" }),
          el("span", { text: formatKb(r.kb) }),
          el("span", { text: `push ${formatDate(r.pushedAt)}` })
        )
      );

      const links = el("div", { class: "repo-links" },
        el("a", {
          class: "btn btn-sm",
          href: repoUrl,
          target: "_blank",
          rel: "noopener noreferrer",
          text: "GitHub ↗"
        })
      );
      if (liveUrl) {
        links.appendChild(
          el("a", {
            class: "btn btn-sm btn-primary",
            href: liveUrl,
            target: "_blank",
            rel: "noopener noreferrer",
            text: "Abrir ↗"
          })
        );
      }

      const seg = el("div", { class: "action-seg", role: "group", "aria-label": `Ação para ${r.name}` });
      [
        ["keep", "Manter"],
        ["archive", "Arquivar"],
        ["delete", "Apagar"]
      ].forEach(([val, lbl]) => {
        seg.appendChild(
          el("button", {
            type: "button",
            "data-sel": val,
            class: action === val ? "is-on" : "",
            "aria-pressed": String(action === val),
            text: lbl,
            onclick: () => {
              state.actions[r.name] = val;
              saveJson(STORAGE_ACTIONS, state.actions);
              renderStats();
              renderRepos();
              if (state.tab === "faxina") renderCommands();
            }
          })
        );
      });

      card.appendChild(el("div", { class: "repo-foot" }, links, seg));
      frag.appendChild(card);
    }

    grid.appendChild(frag);
  }

  function syncGroupChips() {
    $$('[data-group]').forEach((chip) => {
      chip.setAttribute("aria-pressed", String(chip.dataset.group === state.group));
    });
  }

  // Comandos gerados
  function buildMetaCommands() {
    const lines = [
      "#!/usr/bin/env bash",
      "# Metadados: descrições, homepage (GitHub Pages) e topics (100% reversível)",
      "set -euo pipefail",
      ""
    ];
    for (const r of state.repos) {
      if (getAction(r) === "delete" || r.isArchived) continue;
      if (r.suggestedDesc) {
        lines.push(`gh repo edit ${shQuote(DATA.owner + "/" + r.name)} --description ${shQuote(r.suggestedDesc)}`);
      }
      if (r.pagesUrl && !r.homepageUrl) {
        lines.push(`gh repo edit ${shQuote(DATA.owner + "/" + r.name)} --homepage ${shQuote(r.pagesUrl)}`);
      }
      if (r.topics && r.topics.length > 0 && !r.hasTopics) {
        const flags = r.topics.map((t) => `-f ${shQuote("names[]=" + t)}`).join(" ");
        lines.push(`gh api --silent -X PUT ${shQuote("repos/" + DATA.owner + "/" + r.name + "/topics")} -H "Accept: application/vnd.github+json" ${flags}`);
      }
    }
    return lines.length === 4 ? "# Nenhum ajuste de metadados pendente." : lines.join("\n");
  }

  function buildArchiveCommands() {
    const targets = state.repos.filter((r) => getAction(r) === "archive" && !r.isArchived);
    if (!targets.length) return "# Nenhum repositório marcado para arquivar.";
    const lines = [
      "#!/usr/bin/env bash",
      `# Arquivar ${targets.length} repositório(s) — 100% reversível em Settings`,
      "set -euo pipefail",
      ""
    ];
    for (const r of targets) {
      lines.push(`gh repo archive ${shQuote(DATA.owner + "/" + r.name)} --yes`);
    }
    return lines.join("\n");
  }

  function buildDeleteCommands() {
    const targets = state.repos.filter((r) => getAction(r) === "delete");
    if (!targets.length) return "# Nenhum repositório marcado para apagar.";
    const lines = [
      "#!/usr/bin/env bash",
      `# ATENÇÃO: exclusão PERMANENTE de ${targets.length} repositório(s)!`,
      "# Primeiro libere o escopo delete_repo se ainda não tiver:",
      "#   gh auth refresh -h github.com -s delete_repo",
      "set -euo pipefail",
      ""
    ];
    const hasPlayground = targets.some((r) => r.name === "PlayGround");
    if (hasPlayground) {
      lines.push("# ALERTA: PlayGround contém o app Android fris-black na branch opencode-checkpoints/1!");
    }
    lines.push('read -r -p "Digite APAGAR para confirmar: " CONF');
    lines.push('[ "$CONF" = "APAGAR" ] || { echo "Cancelado."; exit 0; }');
    lines.push("");
    for (const r of targets) {
      lines.push(`gh repo delete ${shQuote(DATA.owner + "/" + r.name)} --yes`);
    }
    return lines.join("\n");
  }

  function getCommandText() {
    if (state.cmdMode === "meta") return buildMetaCommands();
    if (state.cmdMode === "archive") return buildArchiveCommands();
    if (state.cmdMode === "delete") return buildDeleteCommands();
    return [
      buildMetaCommands(),
      "",
      "# ----------------------------------------",
      buildArchiveCommands().replace("#!/usr/bin/env bash\n", ""),
      "",
      "# ----------------------------------------",
      buildDeleteCommands().replace("#!/usr/bin/env bash\n", "")
    ].join("\n");
  }

  function renderCommands() {
    $("#cmd-output").textContent = getCommandText();
  }

  // Checklist de alertas
  function renderAlerts() {
    const list = $("#alert-list");
    list.textContent = "";
    const total = DATA.alerts.length;
    const done = DATA.alerts.filter((a) => Boolean(state.doneAlerts[a.id])).length;

    $("#checklist-badge").textContent = `${done} / ${total} concluídos`;
    $("#checklist-bar").style.width = `${Math.round((done / total) * 100)}%`;

    for (const item of DATA.alerts) {
      const checked = Boolean(state.doneAlerts[item.id]);
      const sevCls = item.severity === "danger" ? "badge-danger" : item.severity === "warn" ? "badge-amber" : "";
      const sevLbl = item.severity === "danger" ? "Urgente" : item.severity === "warn" ? "Atenção" : "Ajuste";

      const row = el("div", { class: `alert-item ${checked ? "is-done" : ""}` },
        el("input", {
          type: "checkbox",
          id: item.id,
          checked,
          onchange: (e) => {
            state.doneAlerts[item.id] = e.target.checked;
            saveJson(STORAGE_ALERTS, state.doneAlerts);
            renderAlerts();
            renderStats();
          }
        }),
        el("div", { class: "alert-body" },
          el("div", { class: "alert-title" },
            el("span", { class: `badge ${sevCls}`, style: "margin-right:8px;", text: sevLbl }),
            item.title
          ),
          el("p", { class: "alert-detail", text: item.detail })
        ),
        el("a", {
          class: "btn btn-sm",
          href: safeUrl(item.url),
          target: "_blank",
          rel: "noopener noreferrer",
          text: `${item.actionLabel} ↗`
        })
      );
      list.appendChild(row);
    }
  }

  // Forja de novo projeto
  function linesToList(text, prefix) {
    return String(text || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => `${prefix}${l}`)
      .join("\n") || `${prefix}Definir`;
  }

  function buildNewProjectOutput() {
    const name = $("#np-name").value.trim() || "Novo Projeto";
    const slug = slugify(name);
    const summary = $("#np-summary").value.trim() || "Projeto independente feito por Fabio7X.";
    const stack = $("#np-stack").value.trim() || "A definir";
    const mvp = $("#np-mvp").value;
    const out = $("#np-out").value;

    $("#np-slug-preview").textContent = slug;

    if (state.npOut === "readme") {
      return {
        filename: "README.md",
        content: `# ${name}\n\n> ${summary}\n\n## Sobre\n\nProjeto independente criado por [Fabio7X](https://github.com/${DATA.owner}) (Fris Black Estúdio), pensado para ser leve, direto e funcionar bem no celular.\n\n## Stack\n\n- ${stack}\n\n## Escopo da v0.1 (MVP)\n\n${linesToList(mvp, "- [ ] ")}\n\n## Fora do escopo agora\n\n${linesToList(out, "- ")}\n\n## Como executar\n\n\`\`\`bash\ngit clone https://github.com/${DATA.owner}/${slug}.git\ncd ${slug}\n\`\`\`\n\n## Licença\n\nDistribuído sob a licença **MIT**.\n`
      };
    }

    if (state.npOut === "briefing") {
      return {
        filename: "briefing.md",
        content: `# Briefing — ${name}\n\n- **Slug:** \`${slug}\`\n- **Resumo:** ${summary}\n- **Stack inicial:** ${stack}\n- **Data:** ${new Date().toISOString().slice(0, 10)}\n\n## MVP (v0.1)\n\n${linesToList(mvp, "- [ ] ")}\n\n## Fora do escopo agora\n\n${linesToList(out, "- ")}\n\n## Critério de pronto\n\n- [ ] Fluxo principal rodando sem erro no celular\n- [ ] README.md claro com instruções de uso\n- [ ] Sem chaves, tokens ou dados sensíveis versionados\n`
      };
    }

    return {
      filename: `criar-${slug}.sh`,
      content: `#!/usr/bin/env bash\n# Cria e publica ${name.replace(/[\r\n]+/g, " ")} no GitHub já limpo\nset -euo pipefail\n\nmkdir -p ${shQuote(slug)} && cd ${shQuote(slug)}\ngit init -b main\n\ncat <<'KASULA_EOF' > README.md\n# ${name.replace(/[\r\n]+/g, " ")}\n\n> ${summary.replace(/[\r\n]+/g, " ")}\n\n## Stack\n- ${stack.replace(/[\r\n]+/g, " ")}\nKASULA_EOF\n\nprintf ".DS_Store\\n.env\\nnode_modules/\\n__pycache__/\\n" > .gitignore\n\ngit add .\ngit commit -m ${shQuote("chore: estrutura inicial de " + name.replace(/[\r\n]+/g, " "))}\ngh repo create ${shQuote(DATA.owner + "/" + slug)} --public --description ${shQuote(summary.replace(/[\r\n]+/g, " "))} --source=. --push\n`
    };
  }

  function renderNewProject() {
    $("#np-output").textContent = buildNewProjectOutput().content;
  }

  // Sincronização ao vivo via API pública do GitHub
  async function syncFromGitHub() {
    const btn = $("#btn-sync");
    const status = $("#sync-status");
    btn.disabled = true;
    status.textContent = "Sincronizando com api.github.com...";

    try {
      const res = await fetch(`https://api.github.com/users/${DATA.owner}/repos?per_page=100&sort=updated`, {
        headers: { Accept: "application/vnd.github+json" }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const live = await res.json();
      if (!Array.isArray(live)) throw new Error("Resposta inesperada");

      const byName = new Map(DATA.repos.map((r) => [r.name, r]));
      state.repos = live.map((item) => {
        const prev = byName.get(item.name);
        const liveTopics = Array.isArray(item.topics) ? item.topics.filter((t) => typeof t === "string") : [];
        const hasLivePages = Boolean(item.has_pages);
        const defaultPages = hasLivePages && item.name !== "mundo-blocos-camera" && item.name !== "controle-com-a-mao"
          ? `https://${DATA.owner}.github.io/${item.name}/`
          : "";
        return {
          name: String(item.name),
          htmlUrl: safeUrl(item.html_url),
          group: prev ? prev.group : (item.size === 0 ? "A" : "D"),
          area: prev ? prev.area : "apps",
          lang: item.language || (prev ? prev.lang : "—"),
          kb: Number(item.size) || 0,
          stars: Number(item.stargazers_count) || 0,
          pushedAt: item.pushed_at ? String(item.pushed_at).slice(0, 10) : (prev ? prev.pushedAt : ""),
          isEmpty: Number(item.size) === 0 && (prev ? prev.isEmpty : true),
          isFork: Boolean(item.fork),
          isArchived: Boolean(item.archived),
          pagesUrl: defaultPages,
          homepageUrl: safeUrl(item.homepage || ""),
          desc: item.description || "",
          suggestedDesc: prev && (!item.description || item.description === prev.desc) ? prev.suggestedDesc : null,
          topics: liveTopics.length > 0 ? liveTopics : (prev ? prev.topics : []),
          hasTopics: liveTopics.length > 0,
          defaultAction: prev ? prev.defaultAction : "keep",
          pin: prev ? prev.pin : false,
          note: prev ? prev.note : "Detectado na sincronização ao vivo.",
          alert: prev ? prev.alert : ""
        };
      });

      const now = new Date();
      status.textContent = `Ao vivo · ${state.repos.length} repos (${now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })})`;
      renderStats();
      renderRepos();
      renderCommands();
      showToast(`Sincronizado: ${state.repos.length} repositórios`);
    } catch (err) {
      status.textContent = "Usando snapshot local (17/12/2026)";
      showToast("Sem acesso à API agora — mantendo snapshot local");
    } finally {
      btn.disabled = false;
    }
  }

  function bindEvents() {
    $$(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => setTab(btn.dataset.tab));
    });

    $$("[data-jump-group]").forEach((card) => {
      card.addEventListener("click", () => {
        state.group = card.dataset.jumpGroup;
        state.area = "all";
        $("#area-select").value = "all";
        syncGroupChips();
        setTab("projetos");
        renderRepos();
      });
    });

    $$("[data-group]").forEach((chip) => {
      chip.addEventListener("click", () => {
        state.group = chip.dataset.group;
        syncGroupChips();
        renderRepos();
      });
    });

    $("#search-input").addEventListener("input", (e) => {
      state.query = e.target.value;
      renderRepos();
    });

    $("#area-select").addEventListener("change", (e) => {
      state.area = e.target.value;
      renderRepos();
    });

    $("#sort-select").addEventListener("change", (e) => {
      state.sort = e.target.value;
      renderRepos();
    });

    $("#btn-reset-actions").addEventListener("click", () => {
      state.actions = {};
      saveJson(STORAGE_ACTIONS, {});
      renderStats();
      renderRepos();
      renderCommands();
      showToast("Sugestões padrão restauradas");
    });

    $("#btn-goto-cmd").addEventListener("click", () => setTab("faxina"));

    $$("[data-cmd]").forEach((chip) => {
      chip.addEventListener("click", () => {
        state.cmdMode = chip.dataset.cmd;
        $$("[data-cmd]").forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
        renderCommands();
      });
    });

    $("#btn-copy-cmd").addEventListener("click", () => copyText(getCommandText(), "Comandos copiados!"));
    $("#btn-dl-cmd").addEventListener("click", () => downloadFile(`kasula-${state.cmdMode}.sh`, getCommandText()));

    $$("[data-preset]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const p = PRESETS[chip.dataset.preset];
        if (!p) return;
        $("#np-name").value = p.name;
        $("#np-summary").value = p.summary;
        $("#np-stack").value = p.stack;
        $("#np-mvp").value = p.mvp;
        $("#np-out").value = p.out;
        renderNewProject();
      });
    });

    ["#np-name", "#np-summary", "#np-stack", "#np-mvp", "#np-out"].forEach((id) => {
      $(id).addEventListener("input", renderNewProject);
    });

    $$("[data-np-out]").forEach((chip) => {
      chip.addEventListener("click", () => {
        state.npOut = chip.dataset.npOut;
        $$("[data-np-out]").forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
        renderNewProject();
      });
    });

    $("#btn-copy-np").addEventListener("click", () => {
      const out = buildNewProjectOutput();
      copyText(out.content, `${out.filename} copiado!`);
    });
    $("#btn-dl-np").addEventListener("click", () => {
      const out = buildNewProjectOutput();
      downloadFile(out.filename, out.content);
    });

    $("#btn-copy-profile").addEventListener("click", () => copyText(DATA.profileReadme, "README de perfil copiado!"));
    $("#btn-sync").addEventListener("click", syncFromGitHub);

    document.addEventListener("keydown", (e) => {
      const tag = (e.target && e.target.tagName) || "";
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (e.key === "/" && !typing) {
        e.preventDefault();
        setTab("projetos");
        $("#search-input").focus();
      } else if (e.key === "Escape" && document.activeElement === $("#search-input")) {
        state.query = "";
        $("#search-input").value = "";
        renderRepos();
        $("#search-input").blur();
      }
    });
  }

  function init() {
    initTheme();
    bindEvents();
    $("#profile-output").textContent = DATA.profileReadme;
    renderStats();
    renderRepos();
    renderCommands();
    renderAlerts();
    renderNewProject();
  }

  init();
})();
