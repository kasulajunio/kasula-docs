export class SynapseClient {
  constructor({ baseUrl = "http://127.0.0.1:8090", apiKey = "" } = {}) {
    this.baseUrl = String(baseUrl).replace(/\/+$/, "");
    this.apiKey = apiKey;
  }

  async request(method, path, body) {
    const headers = { accept: "application/json" };
    if (this.apiKey) headers.authorization = `Bearer ${this.apiKey}`;
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await fetch(`${this.baseUrl}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw Object.assign(new Error(data?.error || `HTTP ${res.status}`), { status: res.status });
    return data;
  }

  ready() { return this.request("GET", "/readyz"); }
  run(prompt, { agentId = "agt_nova", swarmMode = false } = {}) { return this.request("POST", "/api/v1/run", { agentId, prompt, swarmMode }); }
  agents = { list: () => this.request("GET", "/api/v1/agents") };
  memory = {
    search: (q, limit = 6) => this.request("GET", `/api/v1/memory?q=${encodeURIComponent(q)}&limit=${limit}`),
    store: (payload) => this.request("POST", "/api/v1/memory", payload),
    consolidate: () => this.request("POST", "/api/v1/memory/consolidate"),
    graph: () => this.request("GET", "/api/v1/graph"),
  };
  tools = {
    list: () => this.request("GET", "/api/v1/tools"),
    invoke: (name, args = {}) => this.request("POST", "/api/v1/tools/invoke", { name, args }),
  };
  guardrails = { scan: (text) => this.request("POST", "/api/v1/guardrails/scan", { text }) };
  evals = { run: () => this.request("POST", "/api/v1/evals/run") };
  mcp(method, params = {}, id = 1) { return this.request("POST", "/mcp", { jsonrpc: "2.0", id, method, params }); }
}
