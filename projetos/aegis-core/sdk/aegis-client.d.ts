export class AegisApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
}

export interface AegisClientOptions {
  baseUrl: string;
  token?: string;
  fetchImpl?: typeof fetch;
}

export interface WorkflowNode {
  id: string;
  name: string;
  type: "transform" | "condition" | "http" | "crypto" | "delay" | "approval" | "kv" | "notify";
  dependsOn?: string[];
  config?: Record<string, unknown>;
  retry?: { maxAttempts?: number; backoffMs?: number; maxBackoffMs?: number };
  when?: string | { node: string; field?: string; equals: unknown };
  position?: { x: number; y: number };
}

export interface WorkflowDefinition {
  defaultInput?: Record<string, unknown>;
  nodes: WorkflowNode[];
}

export class AegisClient {
  constructor(options: AegisClientOptions);
  setToken(token: string): void;
  request<T = unknown>(method: string, path: string, opts?: { body?: unknown; headers?: Record<string, string>; idempotencyKey?: string }): Promise<T>;
  health(): Promise<{ status: string; service: string; version: string; ts: string }>;
  ready(): Promise<Record<string, unknown>>;
  login(email: string, password: string): Promise<{ token: string; user: Record<string, unknown>; tenant: Record<string, unknown> }>;
  me(): Promise<Record<string, unknown>>;
  dashboard(): Promise<Record<string, unknown>>;
  workflows: {
    list(q?: string): Promise<{ items: Record<string, unknown>[] }>;
    get(id: string): Promise<Record<string, unknown>>;
    create(payload: { name: string; slug: string; description?: string; tags?: string[]; definition: WorkflowDefinition }): Promise<Record<string, unknown>>;
    update(id: string, payload: Record<string, unknown>): Promise<Record<string, unknown>>;
    rollback(id: string, version: number): Promise<Record<string, unknown>>;
    delete(id: string): Promise<{ deleted: boolean; id: string }>;
    trigger(id: string, input?: Record<string, unknown>, opts?: { version?: number; idempotencyKey?: string }): Promise<Record<string, unknown>>;
  };
  runs: {
    list(params?: { status?: string; workflowId?: string; limit?: number }): Promise<{ items: Record<string, unknown>[] }>;
    get(id: string): Promise<Record<string, unknown>>;
    cancel(id: string): Promise<Record<string, unknown>>;
    replay(id: string, fromNode?: string | null): Promise<Record<string, unknown>>;
  };
  approvals: {
    list(): Promise<{ items: Record<string, unknown>[] }>;
    decide(id: string, decision: "approved" | "rejected", comment?: string): Promise<Record<string, unknown>>;
  };
  secrets: {
    list(): Promise<{ items: Record<string, unknown>[] }>;
    create(payload: { namespace?: string; name: string; value: string; description?: string; ttlSec?: number }): Promise<Record<string, unknown>>;
    rotate(id: string, value: string, ttlSec?: number): Promise<Record<string, unknown>>;
    reveal(id: string, reason: string): Promise<{ value: string; version: number }>;
    delete(id: string): Promise<{ deleted: boolean; id: string }>;
  };
  audit: {
    list(params?: { limit?: number; offset?: number; action?: string; q?: string }): Promise<{ total: number; items: Record<string, unknown>[] }>;
    verify(): Promise<{ valid: boolean; checked: number; total: number; headHash?: string; brokenAtSeq?: number; reason?: string }>;
  };
}
