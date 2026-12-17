export class SynapseClient {
  constructor(opts?: { baseUrl?: string; apiKey?: string });
  request<T = unknown>(method: string, path: string, body?: unknown): Promise<T>;
  ready(): Promise<Record<string, unknown>>;
  run(prompt: string, opts?: { agentId?: string; swarmMode?: boolean }): Promise<Record<string, unknown>>;
  agents: { list(): Promise<{ items: Record<string, unknown>[] }> };
  memory: {
    search(q: string, limit?: number): Promise<{ items: Record<string, unknown>[] }>;
    store(payload: { title?: string; content: string; tier?: "episodic" | "semantic" | "procedural"; tags?: string[]; importance?: number }): Promise<Record<string, unknown>>;
    consolidate(): Promise<{ deduplicated: number; promotedToSemantic: number; remaining: number }>;
    graph(): Promise<{ nodes: Record<string, unknown>[]; edges: Record<string, unknown>[] }>;
  };
  tools: {
    list(): Promise<{ items: Record<string, unknown>[] }>;
    invoke(name: string, args?: Record<string, unknown>): Promise<{ tool: string; durationMs: number; output: unknown }>;
  };
  guardrails: { scan(text: string): Promise<Record<string, unknown>> };
  evals: { run(): Promise<{ id: string; total: number; passed: number; scorePct: number }> };
  mcp(method: string, params?: Record<string, unknown>, id?: number): Promise<Record<string, unknown>>;
}
