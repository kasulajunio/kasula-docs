export function buildOpenApiSpec(version = "1.0.0") {
  const bearer = [{ BearerAuth: [] }];
  const json = (schema) => ({ "application/json": { schema } });

  return {
    openapi: "3.1.0",
    info: {
      title: "Aegis Core Enterprise Control Plane API",
      version,
      description:
        "API REST + SSE para orquestração de workflows DAG, cofre criptográfico AES-256-GCM (envelope encryption), RBAC multi-tenant, webhooks HMAC-SHA256 e trilha de auditoria imutável SHA-256.",
      license: { name: "MIT" },
    },
    servers: [{ url: "/", description: "Instância atual" }],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT ou API Key (agk_live_...)",
        },
      },
    },
    paths: {
      "/healthz": { get: { tags: ["Sistema"], summary: "Liveness probe", responses: { 200: { description: "OK" } } } },
      "/readyz": { get: { tags: ["Sistema"], summary: "Readiness probe (SQLite + Engine)", responses: { 200: { description: "Ready" } } } },
      "/metrics": { get: { tags: ["Sistema"], summary: "Métricas Prometheus", responses: { 200: { description: "text/plain" } } } },
      "/api/v1/config/public": { get: { tags: ["Auth"], summary: "Configuração pública da instância", responses: { 200: { description: "OK" } } } },
      "/api/v1/auth/login": {
        post: {
          tags: ["Auth"],
          summary: "Autenticar com e-mail e senha (scrypt)",
          requestBody: { required: true, content: json({ type: "object", required: ["email", "password"], properties: { email: { type: "string" }, password: { type: "string" } } }) },
          responses: { 200: { description: "Token JWT + perfil" }, 401: { description: "Credenciais inválidas" } },
        },
      },
      "/api/v1/auth/me": { get: { tags: ["Auth"], summary: "Sessão atual, tenant e permissões", security: bearer, responses: { 200: { description: "OK" } } } },
      "/api/v1/auth/switch-tenant": {
        post: {
          tags: ["Auth"],
          summary: "Alternar tenant ativo (emite novo JWT)",
          security: bearer,
          requestBody: { required: true, content: json({ type: "object", required: ["tenantId"], properties: { tenantId: { type: "string" } } }) },
          responses: { 200: { description: "OK" } },
        },
      },
      "/api/v1/dashboard": { get: { tags: ["Observabilidade"], summary: "KPIs, p50/p95, throughput, circuit breakers e integridade", security: bearer, responses: { 200: { description: "OK" } } } },
      "/api/v1/events": { get: { tags: ["Observabilidade"], summary: "Stream SSE em tempo real (Bearer header)", security: bearer, responses: { 200: { description: "text/event-stream" } } } },
      "/api/v1/workflows": {
        get: { tags: ["Workflows"], summary: "Listar workflows do tenant", security: bearer, responses: { 200: { description: "OK" } } },
        post: {
          tags: ["Workflows"],
          summary: "Criar workflow (valida DAG via Kahn)",
          security: bearer,
          requestBody: { required: true, content: json({ type: "object", required: ["name", "slug", "definition"], properties: { name: { type: "string" }, slug: { type: "string" }, description: { type: "string" }, tags: { type: "array", items: { type: "string" } }, definition: { type: "object" } } }) },
          responses: { 201: { description: "Criado" }, 422: { description: "DAG inválido / ciclo" } },
        },
      },
      "/api/v1/workflows/{id}": {
        get: { tags: ["Workflows"], summary: "Detalhes e versões do workflow", security: bearer, responses: { 200: { description: "OK" } } },
        put: { tags: ["Workflows"], summary: "Publicar nova versão imutável", security: bearer, responses: { 200: { description: "OK" } } },
        delete: { tags: ["Workflows"], summary: "Remover workflow", security: bearer, responses: { 200: { description: "OK" } } },
      },
      "/api/v1/workflows/{id}/rollback": {
        post: { tags: ["Workflows"], summary: "Reverter para versão anterior", security: bearer, responses: { 200: { description: "OK" } } },
      },
      "/api/v1/workflows/{id}/runs": {
        post: {
          tags: ["Execuções"],
          summary: "Disparar execução (suporta header Idempotency-Key)",
          security: bearer,
          responses: { 202: { description: "Enfileirado" } },
        },
      },
      "/api/v1/runs": { get: { tags: ["Execuções"], summary: "Listar execuções", security: bearer, responses: { 200: { description: "OK" } } } },
      "/api/v1/runs/{id}": { get: { tags: ["Execuções"], summary: "Inspecionar execução, steps, logs e Gantt", security: bearer, responses: { 200: { description: "OK" } } } },
      "/api/v1/runs/{id}/cancel": { post: { tags: ["Execuções"], summary: "Cancelar execução ativa", security: bearer, responses: { 200: { description: "OK" } } } },
      "/api/v1/runs/{id}/replay": { post: { tags: ["Execuções"], summary: "Replay a partir do passo que falhou", security: bearer, responses: { 202: { description: "OK" } } } },
      "/api/v1/approvals": { get: { tags: ["Aprovações"], summary: "Listar aprovações humanas (HITL)", security: bearer, responses: { 200: { description: "OK" } } } },
      "/api/v1/approvals/{id}/decide": { post: { tags: ["Aprovações"], summary: "Aprovar ou rejeitar gate humano", security: bearer, responses: { 200: { description: "OK" } } } },
      "/api/v1/dlq": { get: { tags: ["DLQ"], summary: "Listar Dead-Letter Queue", security: bearer, responses: { 200: { description: "OK" } } } },
      "/api/v1/dlq/{id}/requeue": { post: { tags: ["DLQ"], summary: "Reenfileirar item da DLQ via replay", security: bearer, responses: { 202: { description: "OK" } } } },
      "/api/v1/secrets": {
        get: { tags: ["Vault KMS"], summary: "Listar metadados dos segredos (sem valores)", security: bearer, responses: { 200: { description: "OK" } } },
        post: { tags: ["Vault KMS"], summary: "Criar segredo criptografado (AES-256-GCM envelope)", security: bearer, responses: { 201: { description: "Criado" } } },
      },
      "/api/v1/secrets/{id}/rotate": { post: { tags: ["Vault KMS"], summary: "Rotacionar segredo (nova versão + novo DEK)", security: bearer, responses: { 200: { description: "OK" } } } },
      "/api/v1/secrets/{id}/reveal": { post: { tags: ["Vault KMS"], summary: "Revelar valor (exige justificativa auditada + admin)", security: bearer, responses: { 200: { description: "OK" } } } },
      "/api/v1/webhooks": {
        get: { tags: ["Triggers"], summary: "Listar webhooks de entrada", security: bearer, responses: { 200: { description: "OK" } } },
        post: { tags: ["Triggers"], summary: "Criar webhook assinado HMAC-SHA256", security: bearer, responses: { 201: { description: "Criado" } } },
      },
      "/hooks/{slug}": { post: { tags: ["Triggers"], summary: "Receber evento assinado HMAC-SHA256 (X-Aegis-Timestamp + X-Aegis-Signature)", responses: { 202: { description: "Aceito" }, 401: { description: "Assinatura inválida" } } } },
      "/api/v1/schedules": {
        get: { tags: ["Triggers"], summary: "Listar agendamentos", security: bearer, responses: { 200: { description: "OK" } } },
        post: { tags: ["Triggers"], summary: "Criar agendamento periódico", security: bearer, responses: { 201: { description: "Criado" } } },
      },
      "/api/v1/audit": { get: { tags: ["Auditoria"], summary: "Consultar trilha de auditoria", security: bearer, responses: { 200: { description: "OK" } } } },
      "/api/v1/audit/verify": { get: { tags: ["Auditoria"], summary: "Verificar integridade SHA-256 de toda a cadeia", security: bearer, responses: { 200: { description: "OK" } } } },
      "/api/v1/audit/export": { get: { tags: ["Auditoria"], summary: "Exportar ledger em NDJSON ou CSV", security: bearer, responses: { 200: { description: "OK" } } } },
      "/api/v1/apikeys": {
        get: { tags: ["IAM"], summary: "Listar API keys", security: bearer, responses: { 200: { description: "OK" } } },
        post: { tags: ["IAM"], summary: "Emitir API key (exibida uma única vez)", security: bearer, responses: { 201: { description: "Criada" } } },
      },
      "/api/v1/iam/members": { get: { tags: ["IAM"], summary: "Listar membros e papéis RBAC do tenant", security: bearer, responses: { 200: { description: "OK" } } } },
      "/api/v1/kv": { get: { tags: ["State KV"], summary: "Listar chaves KV do tenant", security: bearer, responses: { 200: { description: "OK" } } } },
      "/api/v1/inbox": { get: { tags: ["Sandbox"], summary: "Listar notificações e webhooks recebidos no sandbox", security: bearer, responses: { 200: { description: "OK" } } } },
    },
  };
}
