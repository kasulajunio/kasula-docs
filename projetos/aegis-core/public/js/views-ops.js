import { api } from "./api.js";
import { clear, copyText, el, fmtDate, openModal, statusBadge, toast } from "./dom.js";

function canPerm(state, perm) {
  return state.session?.permissions?.includes(perm);
}

// ==================== APPROVALS & DLQ ====================

export async function renderApprovalsView(root, state, ctx) {
  const [aprRes, dlqRes] = await Promise.all([api("GET", "/api/v1/approvals"), api("GET", "/api/v1/dlq")]);
  const approvals = aprRes.items || [];
  const dlq = dlqRes.items || [];
  const pending = approvals.filter((a) => a.status === "pending");

  clear(root);

  const aprCard = el(
    "div",
    { class: "card" },
    el(
      "div",
      { class: "card-head" },
      el("h3", { text: `Aprovações Humanas (HITL) · ${pending.length} pendente(s)` }),
      el("button", { type: "button", class: "btn btn-sm", text: "↻ Atualizar", onClick: () => ctx.refresh() })
    ),
    el(
      "div",
      { class: "card-body flush" },
      approvals.length === 0
        ? el("div", { class: "empty", text: "Nenhuma solicitação de aprovação registrada. Execute o workflow 'Pipeline de Deploy com Aprovação Humana' para testar." })
        : el(
            "div",
            { class: "table-wrap" },
            el(
              "table",
              {},
              el("thead", {}, el("tr", {}, el("th", { text: "Status" }), el("th", { text: "Título / Instruções" }), el("th", { text: "Workflow" }), el("th", { text: "Criado em" }), el("th", { text: "Ações" }))),
              el(
                "tbody",
                {},
                approvals.map((a) => {
                  const canDecide = a.status === "pending" && canPerm(state, "approvals:decide");
                  return el(
                    "tr",
                    {},
                    el("td", {}, statusBadge(a.status)),
                    el(
                      "td",
                      {},
                      el("strong", { text: a.title }),
                      a.instructions ? el("div", { class: "muted", style: { fontSize: "11.5px", marginTop: "2px" }, text: a.instructions }) : null,
                      a.decision_by ? el("div", { class: "dim", style: { fontSize: "11px", marginTop: "3px" }, text: `Decisão por ${a.decision_by}${a.decision_comment ? ` — "${a.decision_comment}"` : ""}` }) : null
                    ),
                    el("td", {}, el("div", { text: a.workflow_name }), el("div", { class: "mono dim", style: { fontSize: "11px" }, text: a.run_id })),
                    el("td", { class: "mono muted", text: fmtDate(a.created_at) }),
                    el(
                      "td",
                      {},
                      el(
                        "div",
                        { class: "btn-row" },
                        el("button", { type: "button", class: "btn btn-sm", text: "Inspecionar", onClick: () => ctx.openRun(a.run_id) }),
                        canDecide
                          ? el("button", { type: "button", class: "btn btn-sm btn-emerald", text: "✓ Aprovar", onClick: () => ctx.decideApproval(a.id, "approved") })
                          : null,
                        canDecide
                          ? el("button", { type: "button", class: "btn btn-sm btn-danger", text: "✕ Rejeitar", onClick: () => ctx.decideApproval(a.id, "rejected") })
                          : null
                      )
                    )
                  );
                })
              )
            )
          )
    )
  );

  const openDlq = dlq.filter((d) => d.status === "open");
  const dlqCard = el(
    "div",
    { class: "card" },
    el("div", { class: "card-head" }, el("h3", { text: `Dead-Letter Queue (DLQ) · ${openDlq.length} aberto(s)` })),
    el(
      "div",
      { class: "card-body flush" },
      dlq.length === 0
        ? el("div", { class: "empty", text: "DLQ limpa! Nenhuma falha terminal pendente." })
        : el(
            "div",
            { class: "table-wrap" },
            el(
              "table",
              {},
              el("thead", {}, el("tr", {}, el("th", { text: "Status" }), el("th", { text: "Workflow / Nó" }), el("th", { text: "Erro" }), el("th", { text: "Quando" }), el("th", { text: "Ações" }))),
              el(
                "tbody",
                {},
                dlq.map((d) => {
                  const canManage = d.status === "open" && canPerm(state, "dlq:manage");
                  return el(
                    "tr",
                    {},
                    el("td", {}, statusBadge(d.status)),
                    el("td", {}, el("strong", { text: d.workflow_name || d.workflow_id }), el("div", { class: "mono dim", style: { fontSize: "11px" }, text: `nó: ${d.node_id} · ${d.run_id}` })),
                    el("td", { style: { maxWidth: "360px", color: "var(--rose)" }, text: d.error_message }),
                    el("td", { class: "mono muted", text: fmtDate(d.created_at) }),
                    el(
                      "td",
                      {},
                      el(
                        "div",
                        { class: "btn-row" },
                        el("button", { type: "button", class: "btn btn-sm", text: "Ver Run", onClick: () => ctx.openRun(d.run_id) }),
                        canManage
                          ? el("button", {
                              type: "button",
                              class: "btn btn-sm btn-primary",
                              text: "↻ Replay",
                              onClick: async () => {
                                try {
                                  const res = await api("POST", `/api/v1/dlq/${d.id}/requeue`);
                                  toast(`Reenfileirado! Novo run: ${res.run.id}`, "emerald");
                                  ctx.openRun(res.run.id);
                                } catch (e) {
                                  toast(e.message, "rose");
                                }
                              },
                            })
                          : null,
                        canManage
                          ? el("button", {
                              type: "button",
                              class: "btn btn-sm btn-danger",
                              text: "Descartar",
                              onClick: async () => {
                                try {
                                  await api("POST", `/api/v1/dlq/${d.id}/discard`);
                                  toast("Item DLQ descartado.");
                                  ctx.refresh();
                                } catch (e) {
                                  toast(e.message, "rose");
                                }
                              },
                            })
                          : null
                      )
                    )
                  );
                })
              )
            )
          )
    )
  );

  root.append(aprCard, dlqCard);
}

// ==================== SECRETS VAULT (KMS) ====================

export async function renderSecretsView(root, state, ctx) {
  const res = await api("GET", "/api/v1/secrets");
  const items = res.items || [];
  const kms = res.kms || {};
  const canWrite = canPerm(state, "secrets:write");
  const canReveal = canPerm(state, "secrets:reveal");

  clear(root);

  const banner = el(
    "div",
    { class: "banner cyan" },
    el(
      "div",
      {},
      el("strong", { text: "Cofre KMS · Envelope Encryption Ativo" }),
      el("div", {
        class: "mono muted",
        style: { fontSize: "11.5px", marginTop: "3px" },
        text: `${kms.algorithm || "AEGIS-ENV-AES-256-GCM-V1"} · keyId=${kms.keyId} · fingerprint=${kms.fingerprint} · DEK único por versão + AAD`,
      })
    ),
    canWrite
      ? el("button", {
          type: "button",
          class: "btn btn-primary",
          text: "+ Novo Segredo",
          onClick: () => openCreateSecretModal(ctx),
        })
      : el("span", { class: "badge amber", text: `Somente leitura (${state.session.user.role})` })
  );

  const card = el(
    "div",
    { class: "card" },
    el(
      "div",
      { class: "card-head" },
      el("h3", { text: `Segredos cadastrados (${items.length})` }),
      el("span", { class: "dim", style: { fontSize: "11.5px" }, text: "Use {{secret.NOME}} ou {{secret.namespace:NOME}} nos workflows · redação automática em logs" })
    ),
    el(
      "div",
      { class: "card-body flush" },
      items.length === 0
        ? el("div", { class: "empty", text: "Nenhum segredo neste tenant." })
        : el(
            "div",
            { class: "table-wrap" },
            el(
              "table",
              {},
              el("thead", {}, el("tr", {}, el("th", { text: "Namespace" }), el("th", { text: "Nome" }), el("th", { text: "Descrição" }), el("th", { text: "Versão" }), el("th", { text: "Atualizado" }), el("th", { text: "Ações" }))),
              el(
                "tbody",
                {},
                items.map((s) =>
                  el(
                    "tr",
                    {},
                    el("td", {}, el("span", { class: `badge ${s.namespace === "production" ? "rose" : "violet"}`, text: s.namespace })),
                    el(
                      "td",
                      {},
                      el("strong", { class: "mono", text: s.name }),
                      s.expired ? el("span", { class: "badge rose", style: { marginLeft: "6px" }, text: "EXPIRADO" }) : null
                    ),
                    el("td", { class: "muted", text: s.description || "—" }),
                    el("td", { class: "mono", text: `v${s.current_version}` }),
                    el("td", { class: "mono muted", text: fmtDate(s.updated_at) }),
                    el(
                      "td",
                      {},
                      el(
                        "div",
                        { class: "btn-row" },
                        el("button", {
                          type: "button",
                          class: "btn btn-sm",
                          text: "Copiar ref",
                          onClick: () => copyText(s.namespace === "production" ? `{{secret.${s.name}}}` : `{{secret.${s.namespace}:${s.name}}}`),
                        }),
                        canReveal
                          ? el("button", { type: "button", class: "btn btn-sm", text: "Revelar", onClick: () => openRevealSecretModal(s) })
                          : null,
                        canWrite
                          ? el("button", { type: "button", class: "btn btn-sm", text: "Rotacionar", onClick: () => openRotateSecretModal(s, ctx) })
                          : null,
                        canWrite
                          ? el("button", {
                              type: "button",
                              class: "btn btn-sm btn-danger",
                              text: "Excluir",
                              onClick: async () => {
                                try {
                                  await api("DELETE", `/api/v1/secrets/${s.id}`);
                                  toast(`Segredo ${s.name} removido.`);
                                  ctx.refresh();
                                } catch (e) {
                                  toast(e.message, "rose");
                                }
                              },
                            })
                          : null
                      )
                    )
                  )
                )
              )
            )
          )
    )
  );

  root.append(banner, card);
}

function openCreateSecretModal(ctx) {
  const nsIn = el("select", { class: "select" }, el("option", { value: "production", text: "production" }), el("option", { value: "staging", text: "staging" }), el("option", { value: "development", text: "development" }));
  const nameIn = el("input", { class: "input mono", placeholder: "STRIPE_SECRET_KEY" });
  const valIn = el("input", { class: "input mono", type: "password", placeholder: "Valor sensível..." });
  const descIn = el("input", { class: "input", placeholder: "Descrição de uso / rotação" });
  const ttlIn = el("input", { class: "input mono", type: "number", placeholder: "Opcional (ex.: 86400 = 24h)" });

  const { close } = openModal({
    title: "Novo Segredo no Vault KMS",
    body: el(
      "div",
      {},
      el("div", { class: "field" }, el("label", { text: "Namespace" }), nsIn),
      el("div", { class: "field" }, el("label", { text: "Nome (MAIÚSCULAS e _)" }), nameIn),
      el("div", { class: "field" }, el("label", { text: "Valor" }), valIn),
      el("div", { class: "field" }, el("label", { text: "Descrição" }), descIn),
      el("div", { class: "field" }, el("label", { text: "TTL em segundos (opcional)" }), ttlIn)
    ),
    footer: el(
      "div",
      { class: "btn-row" },
      el("button", { type: "button", class: "btn", text: "Cancelar", onClick: () => close() }),
      el("button", {
        type: "button",
        class: "btn btn-primary",
        text: "Criptografar & Salvar",
        onClick: async () => {
          try {
            await api("POST", "/api/v1/secrets", {
              body: {
                namespace: nsIn.value,
                name: nameIn.value.trim().toUpperCase(),
                value: valIn.value,
                description: descIn.value.trim(),
                ttlSec: ttlIn.value ? Number(ttlIn.value) : undefined,
              },
            });
            toast("Segredo criptografado com AES-256-GCM!", "emerald");
            close();
            ctx.refresh();
          } catch (e) {
            toast(e.message, "rose");
          }
        },
      })
    ),
  });
}

function openRotateSecretModal(secret, ctx) {
  const valIn = el("input", { class: "input mono", type: "password", placeholder: "Novo valor (gera novo DEK AES-256)" });
  const { close } = openModal({
    title: `Rotacionar ${secret.namespace}:${secret.name}`,
    body: el(
      "div",
      {},
      el("p", { class: "muted", text: `Versão atual: v${secret.current_version}. A rotação cria a v${secret.current_version + 1} com uma nova chave de dados (DEK) e registra na auditoria.` }),
      el("div", { class: "field" }, el("label", { text: "Novo valor" }), valIn)
    ),
    footer: el(
      "div",
      { class: "btn-row" },
      el("button", { type: "button", class: "btn", text: "Cancelar", onClick: () => close() }),
      el("button", {
        type: "button",
        class: "btn btn-primary",
        text: "Rotacionar",
        onClick: async () => {
          try {
            const res = await api("POST", `/api/v1/secrets/${secret.id}/rotate`, { body: { value: valIn.value } });
            toast(`Rotacionado para v${res.currentVersion}!`, "emerald");
            close();
            ctx.refresh();
          } catch (e) {
            toast(e.message, "rose");
          }
        },
      })
    ),
  });
}

function openRevealSecretModal(secret) {
  const reasonIn = el("input", { class: "input", placeholder: "Ex.: Diagnóstico do incidente INC-2026-091" });
  const outputBox = el("div", {});
  let hideTimer = null;

  const { close } = openModal({
    title: `Revelar ${secret.namespace}:${secret.name}`,
    onClose: () => clearTimeout(hideTimer),
    body: el(
      "div",
      {},
      el("p", { class: "muted", text: "Esta ação é gravada permanentemente na trilha de auditoria criptográfica SHA-256 junto com sua justificativa." }),
      el("div", { class: "field" }, el("label", { text: "Justificativa obrigatória" }), reasonIn),
      outputBox
    ),
    footer: el(
      "div",
      { class: "btn-row" },
      el("button", { type: "button", class: "btn", text: "Fechar", onClick: () => close() }),
      el("button", {
        type: "button",
        class: "btn btn-danger",
        text: "Descriptografar & Auditar",
        onClick: async () => {
          try {
            const res = await api("POST", `/api/v1/secrets/${secret.id}/reveal`, { body: { reason: reasonIn.value } });
            clear(outputBox);
            outputBox.append(
              el("pre", { class: "code-box", style: { marginTop: "8px", borderColor: "var(--amber)" }, text: res.value }),
              el(
                "div",
                { class: "btn-row", style: { marginTop: "8px" } },
                el("button", { type: "button", class: "btn btn-sm btn-primary", text: "Copiar valor", onClick: () => copyText(res.value, "Valor copiado!") }),
                el("span", { class: "dim", style: { fontSize: "11px" }, text: "Será ocultado automaticamente em 15s." })
              )
            );
            clearTimeout(hideTimer);
            hideTimer = setTimeout(() => {
              clear(outputBox);
              outputBox.appendChild(el("div", { class: "muted", text: "Valor ocultado por segurança." }));
            }, 15000);
          } catch (e) {
            toast(e.message, "rose");
          }
        },
      })
    ),
  });
}

// ==================== TRIGGERS, SCHEDULES & SANDBOX ====================

export async function renderTriggersView(root, state, ctx) {
  const [whRes, schRes, wfRes, inbRes, kvRes] = await Promise.all([
    api("GET", "/api/v1/webhooks"),
    api("GET", "/api/v1/schedules"),
    api("GET", "/api/v1/workflows"),
    api("GET", "/api/v1/inbox"),
    api("GET", "/api/v1/kv"),
  ]);
  const webhooks = whRes.items || [];
  const schedules = schRes.items || [];
  const workflows = wfRes.items || [];
  const inbox = inbRes.items || [];
  const kv = kvRes.items || [];
  const canWrite = canPerm(state, "webhooks:write");

  clear(root);

  const whCard = el(
    "div",
    { class: "card" },
    el(
      "div",
      { class: "card-head" },
      el("h3", { text: `Webhooks de Entrada (HMAC-SHA256) · ${webhooks.length}` }),
      canWrite
        ? el("button", { type: "button", class: "btn btn-sm btn-primary", text: "+ Novo Webhook", onClick: () => openCreateWebhookModal(workflows, ctx) })
        : null
    ),
    el(
      "div",
      { class: "card-body flush" },
      webhooks.length === 0
        ? el("div", { class: "empty", text: "Nenhum webhook configurado." })
        : el(
            "div",
            { class: "table-wrap" },
            el(
              "table",
              {},
              el("thead", {}, el("tr", {}, el("th", { text: "Nome / Endpoint" }), el("th", { text: "Workflow" }), el("th", { text: "Disparos" }), el("th", { text: "Ações" }))),
              el(
                "tbody",
                {},
                webhooks.map((h) =>
                  el(
                    "tr",
                    {},
                    el("td", {}, el("strong", { text: h.name }), el("div", { class: "mono dim", style: { fontSize: "11px" }, text: `POST /hooks/${h.slug}` })),
                    el("td", { text: h.workflow_name }),
                    el("td", { class: "mono", text: `${h.trigger_count}x` }),
                    el(
                      "td",
                      {},
                      el(
                        "div",
                        { class: "btn-row" },
                        canWrite
                          ? el("button", {
                              type: "button",
                              class: "btn btn-sm btn-emerald",
                              text: "▶ Disparar Assinado",
                              onClick: async () => {
                                try {
                                  const r = await api("POST", `/api/v1/webhooks/${h.id}/test`, {});
                                  toast(`Webhook HMAC validado! Run ${r.run.id}`, "emerald");
                                  ctx.openRun(r.run.id);
                                } catch (e) {
                                  toast(e.message, "rose");
                                }
                              },
                            })
                          : null,
                        canWrite
                          ? el("button", {
                              type: "button",
                              class: "btn btn-sm btn-danger",
                              text: "Excluir",
                              onClick: async () => {
                                await api("DELETE", `/api/v1/webhooks/${h.id}`);
                                toast("Webhook removido.");
                                ctx.refresh();
                              },
                            })
                          : null
                      )
                    )
                  )
                )
              )
            )
          )
    )
  );

  const schCard = el(
    "div",
    { class: "card" },
    el(
      "div",
      { class: "card-head" },
      el("h3", { text: `Agendamentos (Scheduler) · ${schedules.length}` }),
      canWrite
        ? el("button", { type: "button", class: "btn btn-sm btn-primary", text: "+ Novo Agendamento", onClick: () => openCreateScheduleModal(workflows, ctx) })
        : null
    ),
    el(
      "div",
      { class: "card-body flush" },
      schedules.length === 0
        ? el("div", { class: "empty", text: "Nenhum agendamento configurado." })
        : el(
            "div",
            { class: "table-wrap" },
            el(
              "table",
              {},
              el("thead", {}, el("tr", {}, el("th", { text: "Status" }), el("th", { text: "Nome / Workflow" }), el("th", { text: "Intervalo" }), el("th", { text: "Ações" }))),
              el(
                "tbody",
                {},
                schedules.map((s) =>
                  el(
                    "tr",
                    {},
                    el("td", {}, el("span", { class: `badge ${s.isEnabled ? "emerald" : ""}`, text: s.isEnabled ? "Ativo" : "Pausado" })),
                    el("td", {}, el("strong", { text: s.name }), el("div", { class: "dim", style: { fontSize: "11px" }, text: s.workflow_name })),
                    el("td", { class: "mono", text: `${s.interval_sec}s` }),
                    el(
                      "td",
                      {},
                      canWrite
                        ? el(
                            "div",
                            { class: "btn-row" },
                            el("button", {
                              type: "button",
                              class: "btn btn-sm",
                              text: s.isEnabled ? "Pausar" : "Ativar",
                              onClick: async () => {
                                await api("PATCH", `/api/v1/schedules/${s.id}`, { body: { isEnabled: !s.isEnabled } });
                                ctx.refresh();
                              },
                            }),
                            el("button", {
                              type: "button",
                              class: "btn btn-sm btn-danger",
                              text: "Excluir",
                              onClick: async () => {
                                await api("DELETE", `/api/v1/schedules/${s.id}`);
                                ctx.refresh();
                              },
                            })
                          )
                        : el("span", { class: "dim", text: "—" })
                    )
                  )
                )
              )
            )
          )
    )
  );

  const inboxCard = el(
    "div",
    { class: "card" },
    el("div", { class: "card-head" }, el("h3", { text: `Sandbox Inbox & Notificações (${inbox.length})` })),
    el(
      "div",
      { class: "card-body flush" },
      inbox.length === 0
        ? el("div", { class: "empty", text: "Nenhuma mensagem recebida ainda. Execute um workflow com step 'notify' ou 'sandbox://inbox/...'." })
        : el(
            "div",
            { class: "table-wrap" },
            el(
              "table",
              {},
              el("thead", {}, el("tr", {}, el("th", { text: "Canal" }), el("th", { text: "Método" }), el("th", { text: "Payload" }), el("th", { text: "Recebido" }))),
              el(
                "tbody",
                {},
                inbox.slice(0, 25).map((m) =>
                  el(
                    "tr",
                    {},
                    el("td", {}, el("span", { class: "badge violet", text: `#${m.channel}` })),
                    el("td", { class: "mono", text: m.method }),
                    el("td", { class: "mono muted", style: { maxWidth: "420px", fontSize: "11px", wordBreak: "break-word" }, text: JSON.stringify(m.body) }),
                    el("td", { class: "mono dim", text: fmtDate(m.receivedAt) })
                  )
                )
              )
            )
          )
    )
  );

  const kvCard = el(
    "div",
    { class: "card" },
    el("div", { class: "card-head" }, el("h3", { text: `KV State Store (${kv.length})` })),
    el(
      "div",
      { class: "card-body flush" },
      kv.length === 0
        ? el("div", { class: "empty", text: "Nenhuma chave KV gravada pelos workflows." })
        : el(
            "div",
            { class: "table-wrap" },
            el(
              "table",
              {},
              el("thead", {}, el("tr", {}, el("th", { text: "Chave" }), el("th", { text: "Valor JSON" }), el("th", { text: "Atualizado" }))),
              el(
                "tbody",
                {},
                kv.map((k) =>
                  el("tr", {}, el("td", { class: "mono", text: k.key }), el("td", { class: "mono muted", style: { fontSize: "11px" }, text: JSON.stringify(k.value) }), el("td", { class: "mono dim", text: fmtDate(k.updatedAt) }))
                )
              )
            )
          )
    )
  );

  root.append(el("div", { class: "grid grid-2" }, whCard, schCard), inboxCard, kvCard);
}

function openCreateWebhookModal(workflows, ctx) {
  const nameIn = el("input", { class: "input", placeholder: "Stripe · Invoice Paid" });
  const slugIn = el("input", { class: "input mono", placeholder: "stripe-invoice-paid" });
  const wfSel = el("select", { class: "select" }, workflows.map((w) => el("option", { value: w.id, text: `${w.name} (${w.slug})` })));
  const { close } = openModal({
    title: "Novo Webhook Assinado (HMAC-SHA256)",
    body: el(
      "div",
      {},
      el("div", { class: "field" }, el("label", { text: "Nome" }), nameIn),
      el("div", { class: "field" }, el("label", { text: "Slug (POST /hooks/<slug>)" }), slugIn),
      el("div", { class: "field" }, el("label", { text: "Workflow de destino" }), wfSel)
    ),
    footer: el(
      "div",
      { class: "btn-row" },
      el("button", { type: "button", class: "btn", text: "Cancelar", onClick: () => close() }),
      el("button", {
        type: "button",
        class: "btn btn-primary",
        text: "Criar Webhook",
        onClick: async () => {
          try {
            const res = await api("POST", "/api/v1/webhooks", { body: { name: nameIn.value, slug: slugIn.value, workflowId: wfSel.value } });
            close();
            openModal({
              title: "Webhook criado — salve o Signing Secret",
              body: el(
                "div",
                {},
                el("p", { class: "muted", text: "Este segredo HMAC-SHA256 não será exibido novamente. Assine com HMAC(secret, `${timestamp}.${rawBody}`)." }),
                el("pre", { class: "code-box", text: `Endpoint: POST ${res.endpoint}\nSecret:   ${res.signingSecret}` })
              ),
              footer: el("button", { type: "button", class: "btn btn-primary", text: "Copiar secret", onClick: () => copyText(res.signingSecret) }),
            });
            ctx.refresh();
          } catch (e) {
            toast(e.message, "rose");
          }
        },
      })
    ),
  });
}

function openCreateScheduleModal(workflows, ctx) {
  const nameIn = el("input", { class: "input", placeholder: "Health check a cada 5 min" });
  const wfSel = el("select", { class: "select" }, workflows.map((w) => el("option", { value: w.id, text: w.name })));
  const intIn = el("input", { class: "input mono", type: "number", value: "300", min: "10" });
  const { close } = openModal({
    title: "Novo Agendamento",
    body: el(
      "div",
      {},
      el("div", { class: "field" }, el("label", { text: "Nome" }), nameIn),
      el("div", { class: "field" }, el("label", { text: "Workflow" }), wfSel),
      el("div", { class: "field" }, el("label", { text: "Intervalo em segundos (mín. 10)" }), intIn)
    ),
    footer: el(
      "div",
      { class: "btn-row" },
      el("button", { type: "button", class: "btn", text: "Cancelar", onClick: () => close() }),
      el("button", {
        type: "button",
        class: "btn btn-primary",
        text: "Criar",
        onClick: async () => {
          try {
            await api("POST", "/api/v1/schedules", { body: { name: nameIn.value, workflowId: wfSel.value, intervalSec: Number(intIn.value) } });
            toast("Agendamento criado!", "emerald");
            close();
            ctx.refresh();
          } catch (e) {
            toast(e.message, "rose");
          }
        },
      })
    ),
  });
}

// ==================== AUDIT LEDGER ====================

export async function renderAuditView(root, state) {
  const verify = await api("GET", "/api/v1/audit/verify");
  const canRead = canPerm(state, "audit:read");
  const canExport = canPerm(state, "audit:export");
  const auditRes = canRead ? await api("GET", "/api/v1/audit?limit=150") : { total: 0, items: [] };

  clear(root);

  const verifyBanner = el(
    "div",
    { class: `banner ${verify.valid ? "emerald" : "rose"}` },
    el(
      "div",
      {},
      el("strong", { text: verify.valid ? `✓ CADEIA SHA-256 ÍNTEGRA — ${verify.checked} bloco(s) verificados em ${verify.durationMs} ms` : `⚠ ADULTERAÇÃO DETECTADA NO BLOCO #${verify.brokenAtSeq}` }),
      el("div", {
        class: "mono muted",
        style: { fontSize: "11px", marginTop: "3px", wordBreak: "break-all" },
        text: verify.valid ? `HEAD: ${verify.headHash}` : verify.reason,
      })
    ),
    el(
      "div",
      { class: "btn-row" },
      el("button", {
        type: "button",
        class: "btn btn-sm btn-emerald",
        text: "Verificar novamente",
        onClick: () => renderAuditView(root, state),
      }),
      canExport
        ? el("button", { type: "button", class: "btn btn-sm", text: "Exportar NDJSON", onClick: () => downloadAudit("ndjson") })
        : null,
      canExport
        ? el("button", { type: "button", class: "btn btn-sm", text: "Exportar CSV", onClick: () => downloadAudit("csv") })
        : null
    )
  );

  const searchIn = el("input", { class: "input", style: { maxWidth: "280px" }, placeholder: "Filtrar ação, ator ou recurso..." });
  const tbody = el("tbody", {});

  function fillRows(items) {
    clear(tbody);
    if (!canRead) {
      tbody.appendChild(el("tr", {}, el("td", { colspan: "6", class: "empty", text: "Seu papel atual (viewer) pode validar a integridade da cadeia, mas não consultar o payload detalhado dos logs." })));
      return;
    }
    if (items.length === 0) {
      tbody.appendChild(el("tr", {}, el("td", { colspan: "6", class: "empty", text: "Nenhuma entrada encontrada." })));
      return;
    }
    for (const i of items) {
      tbody.appendChild(
        el(
          "tr",
          {},
          el("td", { class: "mono muted", text: `#${i.seq}` }),
          el("td", { class: "mono dim", text: fmtDate(i.createdAt) }),
          el("td", {}, el("span", { class: `badge ${i.action.includes("failed") || i.action.includes("forbidden") || i.action.includes("rejected") ? "rose" : i.action.includes("revealed") ? "amber" : "cyan"}`, text: i.action })),
          el("td", { class: "mono", style: { fontSize: "11.5px" }, text: i.actorLabel }),
          el("td", { class: "mono muted", style: { fontSize: "11.5px" }, text: `${i.resourceType}:${i.resourceId}` }),
          el("td", { class: "mono dim", style: { fontSize: "10.5px" }, title: `prev: ${i.prevHash}\nhash: ${i.entryHash}`, text: `${i.prevHash.slice(0, 8)} → ${i.entryHash.slice(0, 12)}` })
        )
      );
    }
  }
  fillRows(auditRes.items || []);

  searchIn.addEventListener("input", () => {
    const q = searchIn.value.trim().toLowerCase();
    const filtered = (auditRes.items || []).filter(
      (i) => !q || i.action.toLowerCase().includes(q) || i.actorLabel.toLowerCase().includes(q) || i.resourceId.toLowerCase().includes(q)
    );
    fillRows(filtered);
  });

  const card = el(
    "div",
    { class: "card" },
    el("div", { class: "card-head" }, el("h3", { text: `Trilha de Auditoria Imutável (${auditRes.total})` }), searchIn),
    el(
      "div",
      { class: "card-body flush" },
      el(
        "div",
        { class: "table-wrap" },
        el("table", {}, el("thead", {}, el("tr", {}, el("th", { text: "Seq" }), el("th", { text: "Timestamp" }), el("th", { text: "Ação" }), el("th", { text: "Ator" }), el("th", { text: "Recurso" }), el("th", { text: "Hash Chain (SHA-256)" }))), tbody)
      )
    )
  );

  root.append(verifyBanner, card);
}

async function downloadAudit(format) {
  try {
    const res = await api("GET", `/api/v1/audit/export?format=${format}`, { raw: true });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = new Blob([res.text], { type: format === "csv" ? "text/csv" : "application/x-ndjson" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `aegis-audit-ledger.${format}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(`Ledger exportado em ${format.toUpperCase()}!`, "emerald");
  } catch (e) {
    toast(e.message, "rose");
  }
}

// ==================== IAM & API KEYS ====================

export async function renderIamView(root, state, ctx) {
  clear(root);
  const canIam = canPerm(state, "iam:read");
  const canWriteIam = canPerm(state, "iam:write");
  const canKeys = canPerm(state, "apikeys:read");
  const canWriteKeys = canPerm(state, "apikeys:write");

  if (!canIam && !canKeys) {
    root.appendChild(
      el(
        "div",
        { class: "banner amber" },
        el("div", {}, el("strong", { text: "Acesso restrito por RBAC" }), el("div", { class: "muted", text: `Seu papel atual é '${state.session.user.role}'. Gestão de IAM e API Keys exige papel 'admin' ou 'owner'.` }))
      )
    );
  } else {
    const [memRes, keyRes] = await Promise.all([api("GET", "/api/v1/iam/members"), api("GET", "/api/v1/apikeys")]);
    const members = memRes.items || [];
    const keys = keyRes.items || [];

    const memCard = el(
      "div",
      { class: "card" },
      el(
        "div",
        { class: "card-head" },
        el("h3", { text: `Membros do Tenant · ${members.length}` }),
        canWriteIam
          ? el("button", { type: "button", class: "btn btn-sm btn-primary", text: "+ Novo Membro", onClick: () => openCreateMemberModal(ctx) })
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
            el("thead", {}, el("tr", {}, el("th", { text: "Usuário" }), el("th", { text: "E-mail" }), el("th", { text: "Papel RBAC" }), el("th", { text: "Último login" }))),
            el(
              "tbody",
              {},
              members.map((m) => {
                const roleCell = canWriteIam
                  ? el(
                      "select",
                      {
                        class: "select",
                        style: { width: "130px", padding: "4px 8px", fontSize: "12px" },
                        onChange: async (e) => {
                          try {
                            await api("PATCH", `/api/v1/iam/members/${m.id}`, { body: { role: e.target.value } });
                            toast(`Papel de ${m.email} atualizado para ${e.target.value}.`, "emerald");
                            ctx.refresh();
                          } catch (err) {
                            toast(err.message, "rose");
                          }
                        },
                      },
                      ["owner", "admin", "operator", "viewer"].map((r) => el("option", { value: r, text: r, selected: r === m.role }))
                    )
                  : el("span", { class: "badge violet", text: m.role });
                return el("tr", {}, el("td", {}, el("strong", { text: m.name })), el("td", { class: "mono muted", text: m.email }), el("td", {}, roleCell), el("td", { class: "mono dim", text: fmtDate(m.last_login_at) }));
              })
            )
          )
        )
      )
    );

    const keyCard = el(
      "div",
      { class: "card" },
      el(
        "div",
        { class: "card-head" },
        el("h3", { text: `API Keys (Hash SHA-256) · ${keys.length}` }),
        canWriteKeys
          ? el("button", { type: "button", class: "btn btn-sm btn-primary", text: "+ Emitir API Key", onClick: () => openCreateApiKeyModal(ctx) })
          : null
      ),
      el(
        "div",
        { class: "card-body flush" },
        keys.length === 0
          ? el("div", { class: "empty", text: "Nenhuma API key emitida ainda." })
          : el(
              "div",
              { class: "table-wrap" },
              el(
                "table",
                {},
                el("thead", {}, el("tr", {}, el("th", { text: "Nome / Prefixo" }), el("th", { text: "Papel" }), el("th", { text: "Escopos" }), el("th", { text: "Status" }), el("th", { text: "Ações" }))),
                el(
                  "tbody",
                  {},
                  keys.map((k) =>
                    el(
                      "tr",
                      {},
                      el("td", {}, el("strong", { text: k.name }), el("div", { class: "mono dim", style: { fontSize: "11px" }, text: `${k.key_prefix}••••••••` })),
                      el("td", {}, el("span", { class: "badge cyan", text: k.role })),
                      el("td", { class: "mono muted", style: { fontSize: "11px" }, text: (k.scopes || []).join(", ") }),
                      el("td", {}, el("span", { class: `badge ${k.revoked_at ? "rose" : "emerald"}`, text: k.revoked_at ? "Revogada" : "Ativa" })),
                      el(
                        "td",
                        {},
                        !k.revoked_at && canWriteKeys
                          ? el("button", {
                              type: "button",
                              class: "btn btn-sm btn-danger",
                              text: "Revogar",
                              onClick: async () => {
                                await api("DELETE", `/api/v1/apikeys/${k.id}`);
                                toast("API key revogada!", "amber");
                                ctx.refresh();
                              },
                            })
                          : el("span", { class: "dim", text: "—" })
                      )
                    )
                  )
                )
              )
            )
      )
    );

    root.append(memCard, keyCard);
  }

  // RBAC Matrix reference
  const matrix = [
    ["Dashboard & Telemetria SSE", "✓", "✓", "✓", "✓"],
    ["Ler workflows, execuções e metadados", "✓", "✓", "✓", "✓"],
    ["Criar/editar workflows, disparar, replay, aprovar", "—", "✓", "✓", "✓"],
    ["Consultar trilha de auditoria detalhada", "—", "✓", "✓", "✓"],
    ["Criar, rotacionar e revelar segredos KMS", "—", "—", "✓", "✓"],
    ["Emitir/revogar API Keys e exportar auditoria", "—", "—", "✓", "✓"],
    ["Adicionar membros e alterar papéis RBAC", "—", "—", "—", "✓"],
  ];
  root.appendChild(
    el(
      "div",
      { class: "card" },
      el("div", { class: "card-head" }, el("h3", { text: "Matriz de Permissões RBAC" })),
      el(
        "div",
        { class: "card-body flush" },
        el(
          "div",
          { class: "table-wrap" },
          el(
            "table",
            {},
            el("thead", {}, el("tr", {}, el("th", { text: "Capacidade" }), el("th", { text: "viewer" }), el("th", { text: "operator" }), el("th", { text: "admin" }), el("th", { text: "owner" }))),
            el(
              "tbody",
              {},
              matrix.map((row) =>
                el(
                  "tr",
                  {},
                  row.map((cell, idx) =>
                    el("td", { style: idx > 0 ? { color: cell === "✓" ? "var(--emerald)" : "var(--text-dim)", fontWeight: cell === "✓" ? "700" : "400" } : {}, text: cell })
                  )
                )
              )
            )
          )
        )
      )
    )
  );
}

function openCreateApiKeyModal(ctx) {
  const nameIn = el("input", { class: "input", placeholder: "CI/CD GitHub Actions" });
  const roleSel = el("select", { class: "select" }, ["operator", "viewer", "admin"].map((r) => el("option", { value: r, text: r })));
  const scopeIn = el("input", { class: "input mono", value: "*", placeholder: "* ou workflows:read,runs:execute" });
  const daysIn = el("input", { class: "input mono", type: "number", placeholder: "90 (vazio = sem expiração)" });
  const { close } = openModal({
    title: "Emitir Nova API Key",
    body: el(
      "div",
      {},
      el("div", { class: "field" }, el("label", { text: "Nome" }), nameIn),
      el("div", { class: "field" }, el("label", { text: "Papel RBAC" }), roleSel),
      el("div", { class: "field" }, el("label", { text: "Escopos (separados por vírgula)" }), scopeIn),
      el("div", { class: "field" }, el("label", { text: "Expiração em dias (opcional)" }), daysIn)
    ),
    footer: el(
      "div",
      { class: "btn-row" },
      el("button", { type: "button", class: "btn", text: "Cancelar", onClick: () => close() }),
      el("button", {
        type: "button",
        class: "btn btn-primary",
        text: "Gerar Chave",
        onClick: async () => {
          try {
            const scopes = scopeIn.value.split(",").map((s) => s.trim()).filter(Boolean);
            const res = await api("POST", "/api/v1/apikeys", {
              body: {
                name: nameIn.value,
                role: roleSel.value,
                scopes,
                expiresInDays: daysIn.value ? Number(daysIn.value) : undefined,
              },
            });
            close();
            openModal({
              title: "API Key emitida — copie agora",
              body: el(
                "div",
                {},
                el("p", { class: "muted", text: "Apenas o hash SHA-256 é armazenado no servidor. Você não poderá ver esta chave novamente." }),
                el("pre", { class: "code-box", text: res.token })
              ),
              footer: el("button", { type: "button", class: "btn btn-primary", text: "Copiar API Key", onClick: () => copyText(res.token, "API Key copiada!") }),
            });
            ctx.refresh();
          } catch (e) {
            toast(e.message, "rose");
          }
        },
      })
    ),
  });
}

function openCreateMemberModal(ctx) {
  const nameIn = el("input", { class: "input", placeholder: "Ana Souza" });
  const emailIn = el("input", { class: "input", type: "email", placeholder: "ana@empresa.com.br" });
  const passIn = el("input", { class: "input", type: "password", placeholder: "Mínimo 8 caracteres" });
  const roleSel = el("select", { class: "select" }, ["operator", "viewer", "admin", "owner"].map((r) => el("option", { value: r, text: r })));
  const { close } = openModal({
    title: "Adicionar Membro ao Tenant",
    body: el(
      "div",
      {},
      el("div", { class: "field" }, el("label", { text: "Nome completo" }), nameIn),
      el("div", { class: "field" }, el("label", { text: "E-mail" }), emailIn),
      el("div", { class: "field" }, el("label", { text: "Senha inicial (scrypt)" }), passIn),
      el("div", { class: "field" }, el("label", { text: "Papel RBAC" }), roleSel)
    ),
    footer: el(
      "div",
      { class: "btn-row" },
      el("button", { type: "button", class: "btn", text: "Cancelar", onClick: () => close() }),
      el("button", {
        type: "button",
        class: "btn btn-primary",
        text: "Adicionar",
        onClick: async () => {
          try {
            await api("POST", "/api/v1/iam/members", { body: { name: nameIn.value, email: emailIn.value, password: passIn.value, role: roleSel.value } });
            toast("Membro adicionado!", "emerald");
            close();
            ctx.refresh();
          } catch (e) {
            toast(e.message, "rose");
          }
        },
      })
    ),
  });
}

// ==================== API EXPLORER (OPENAPI 3.1) ====================

export async function renderApiExplorerView(root) {
  const spec = await api("GET", "/api/v1/openapi.json");
  const endpoints = [];
  for (const [p, methods] of Object.entries(spec.paths || {})) {
    for (const [m, info] of Object.entries(methods)) {
      endpoints.push({ method: m.toUpperCase(), path: p, summary: info.summary || "", tag: info.tags?.[0] || "Geral" });
    }
  }

  clear(root);

  const methodSel = el("select", { class: "select mono", style: { width: "110px" } }, ["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => el("option", { value: m, text: m })));
  const pathIn = el("input", { class: "input mono", value: "/api/v1/dashboard" });
  const bodyIn = el("textarea", { class: "textarea code", style: { minHeight: "100px" }, placeholder: '{"input": {}}' });
  const metaLine = el("div", { class: "mono muted", style: { fontSize: "11.5px" }, text: "Pronto para enviar com seu token Bearer ativo." });
  const respPre = el("pre", { class: "code-box", style: { maxHeight: "360px" }, text: "// Clique em 'Enviar' para testar qualquer endpoint da API REST." });

  async function send() {
    metaLine.textContent = "Enviando...";
    try {
      const m = methodSel.value;
      const body = !["GET", "DELETE"].includes(m) && bodyIn.value.trim() ? bodyIn.value : undefined;
      const r = await api(m, pathIn.value.trim(), { body, raw: true });
      const rl = r.headers.get("x-ratelimit-remaining");
      const rid = r.headers.get("x-request-id");
      metaLine.textContent = `HTTP ${r.status} · ${r.elapsedMs} ms${rl ? ` · RateLimit rem: ${rl}` : ""}${rid ? ` · ${rid}` : ""}`;
      try {
        respPre.textContent = JSON.stringify(JSON.parse(r.text), null, 2);
      } catch {
        respPre.textContent = r.text;
      }
    } catch (e) {
      metaLine.textContent = `Erro: ${e.message}`;
      respPre.textContent = e.message;
    }
  }

  const listCard = el(
    "div",
    { class: "card" },
    el(
      "div",
      { class: "card-head" },
      el("h3", { text: `OpenAPI ${spec.openapi} · ${endpoints.length} rotas` }),
      el("a", { class: "btn btn-sm", href: "./api/v1/openapi.json", target: "_blank", rel: "noopener noreferrer", text: "JSON ↗" })
    ),
    el(
      "div",
      { class: "card-body", style: { maxHeight: "560px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "4px" } },
      endpoints.map((ep) =>
        el(
          "button",
          {
            type: "button",
            class: "cmd-item",
            style: { flexDirection: "column", alignItems: "flex-start", gap: "2px", padding: "7px 10px" },
            onClick: () => {
              methodSel.value = ep.method;
              pathIn.value = ep.path;
              bodyIn.value = ep.method === "POST" || ep.method === "PUT" ? "{\n  \n}" : "";
            },
          },
          el(
            "div",
            { style: { display: "flex", gap: "6px", alignItems: "center", width: "100%" } },
            el("span", { class: `badge ${ep.method === "GET" ? "emerald" : ep.method === "DELETE" ? "rose" : "cyan"}`, style: { fontSize: "9.5px" }, text: ep.method }),
            el("span", { class: "mono truncate", style: { fontSize: "11px" }, text: ep.path })
          ),
          el("span", { class: "dim", style: { fontSize: "10.5px" }, text: `${ep.tag} · ${ep.summary}` })
        )
      )
    )
  );

  const playgroundCard = el(
    "div",
    { class: "card" },
    el(
      "div",
      { class: "card-head" },
      el("h3", { text: "Console REST Interativo" }),
      el("button", {
        type: "button",
        class: "btn btn-sm",
        text: "Copiar cURL",
        onClick: () => {
          const m = methodSel.value;
          const p = pathIn.value.trim();
          const b = !["GET", "DELETE"].includes(m) && bodyIn.value.trim() ? ` -H 'Content-Type: application/json' -d '${bodyIn.value.trim().replace(/'/g, "'\\''")}'` : "";
          copyText(`curl -s -X ${m} -H "Authorization: Bearer $AEGIS_TOKEN"${b} "http://127.0.0.1:8080${p}"`, "cURL copiado!");
        },
      })
    ),
    el(
      "div",
      { class: "card-body" },
      el(
        "div",
        { style: { display: "flex", gap: "8px", marginBottom: "12px" } },
        methodSel,
        pathIn,
        el("button", { type: "button", class: "btn btn-primary", text: "▶ Enviar", onClick: send })
      ),
      el("div", { class: "field" }, el("label", { text: "Body JSON (POST / PUT / PATCH)" }), bodyIn),
      el("div", { style: { marginBottom: "8px" } }, metaLine),
      respPre
    )
  );

  root.appendChild(el("div", { class: "grid grid-split" }, listCard, playgroundCard));
}
