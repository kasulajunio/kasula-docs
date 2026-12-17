export class AegisApiError extends Error {
  constructor(status, code, message, details) {
    super(message || `HTTP ${status}`);
    this.name = "AegisApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class AegisClient {
  constructor({ baseUrl, token = "", fetchImpl = globalThis.fetch } = {}) {
    if (!baseUrl) throw new Error("AegisClient requires baseUrl.");
    this.baseUrl = String(baseUrl).replace(/\/+$/, "");
    this.token = token;
    this.fetch = fetchImpl.bind(globalThis);
  }

  setToken(token) {
    this.token = token;
  }

  async request(method, path, { body, headers = {}, idempotencyKey } = {}) {
    const reqHeaders = { accept: "application/json", ...headers };
    if (this.token) reqHeaders.authorization = `Bearer ${this.token}`;
    if (idempotencyKey) reqHeaders["idempotency-key"] = idempotencyKey;
    let payload;
    if (body !== undefined) {
      reqHeaders["content-type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const res = await this.fetch(`${this.baseUrl}${path}`, { method, headers: reqHeaders, body: payload });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    if (!res.ok) {
      throw new AegisApiError(res.status, json?.error?.code || "HTTP_ERROR", json?.error?.message || res.statusText, json?.error?.details);
    }
    return json;
  }

  health() { return this.request("GET", "/healthz"); }
  ready() { return this.request("GET", "/readyz"); }
  async login(email, password) {
    const res = await this.request("POST", "/api/v1/auth/login", { body: { email, password } });
    this.token = res.token;
    return res;
  }
  me() { return this.request("GET", "/api/v1/auth/me"); }
  dashboard() { return this.request("GET", "/api/v1/dashboard"); }

  workflows = {
    list: (q = "") => this.request("GET", `/api/v1/workflows${q ? `?q=${encodeURIComponent(q)}` : ""}`),
    get: (id) => this.request("GET", `/api/v1/workflows/${encodeURIComponent(id)}`),
    create: (payload) => this.request("POST", "/api/v1/workflows", { body: payload }),
    update: (id, payload) => this.request("PUT", `/api/v1/workflows/${encodeURIComponent(id)}`, { body: payload }),
    rollback: (id, version) => this.request("POST", `/api/v1/workflows/${encodeURIComponent(id)}/rollback`, { body: { version } }),
    delete: (id) => this.request("DELETE", `/api/v1/workflows/${encodeURIComponent(id)}`),
    trigger: (id, input = {}, opts = {}) =>
      this.request("POST", `/api/v1/workflows/${encodeURIComponent(id)}/runs`, { body: { input, version: opts.version }, idempotencyKey: opts.idempotencyKey }),
  };

  runs = {
    list: (params = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== "")).toString();
      return this.request("GET", `/api/v1/runs${qs ? `?${qs}` : ""}`);
    },
    get: (id) => this.request("GET", `/api/v1/runs/${encodeURIComponent(id)}`),
    cancel: (id) => this.request("POST", `/api/v1/runs/${encodeURIComponent(id)}/cancel`),
    replay: (id, fromNode = null) => this.request("POST", `/api/v1/runs/${encodeURIComponent(id)}/replay`, { body: { fromNode } }),
  };

  approvals = {
    list: () => this.request("GET", "/api/v1/approvals"),
    decide: (id, decision, comment = "") =>
      this.request("POST", `/api/v1/approvals/${encodeURIComponent(id)}/decide`, { body: { decision, comment } }),
  };

  secrets = {
    list: () => this.request("GET", "/api/v1/secrets"),
    create: (payload) => this.request("POST", "/api/v1/secrets", { body: payload }),
    rotate: (id, value, ttlSec) => this.request("POST", `/api/v1/secrets/${encodeURIComponent(id)}/rotate`, { body: { value, ttlSec } }),
    reveal: (id, reason) => this.request("POST", `/api/v1/secrets/${encodeURIComponent(id)}/reveal`, { body: { reason } }),
    delete: (id) => this.request("DELETE", `/api/v1/secrets/${encodeURIComponent(id)}`),
  };

  audit = {
    list: (params = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== "")).toString();
      return this.request("GET", `/api/v1/audit${qs ? `?${qs}` : ""}`);
    },
    verify: () => this.request("GET", "/api/v1/audit/verify"),
  };
}
