import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(__dirname, "..");

function parseBool(v, fb) {
  if (v === undefined || v === null || v === "") return fb;
  return ["1", "true", "yes", "on"].includes(String(v).trim().toLowerCase());
}

function parseIntSafe(v, fb, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const n = Number.parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fb;
}

function resolveMasterKey(env, dataDir, isMemory) {
  if (env.SYNAPSE_MASTER_KEY && env.SYNAPSE_MASTER_KEY.trim().length >= 16) {
    return env.SYNAPSE_MASTER_KEY.trim();
  }
  if (isMemory) return crypto.randomBytes(32).toString("hex");
  const keyPath = path.join(dataDir, ".master.key");
  if (fs.existsSync(keyPath)) {
    const existing = fs.readFileSync(keyPath, "utf8").trim();
    if (existing.length >= 32) return existing;
  }
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const key = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(keyPath, key + "\n", { mode: 0o600 });
  return key;
}

export function loadConfig(overrides = {}) {
  const env = { ...process.env, ...overrides };
  const dataDir = path.resolve(PROJECT_ROOT, env.SYNAPSE_DATA_DIR || "./data");
  const rawDb = overrides.dbPath ?? env.SYNAPSE_DB_PATH ?? path.join(dataDir, "synapse.db");
  const isMemory = rawDb === ":memory:";
  const dbPath = isMemory ? ":memory:" : path.resolve(PROJECT_ROOT, rawDb);
  if (!isMemory) fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  return {
    version: "1.0.0",
    host: overrides.host ?? env.SYNAPSE_HOST ?? "0.0.0.0",
    port: overrides.port !== undefined ? Number(overrides.port) : parseIntSafe(env.SYNAPSE_PORT, 8090, 0, 65535),
    dataDir,
    dbPath,
    publicDir: path.join(PROJECT_ROOT, "public"),
    logLevel: (overrides.logLevel ?? env.SYNAPSE_LOG_LEVEL ?? "info").toLowerCase(),
    localMode: overrides.localMode !== undefined ? Boolean(overrides.localMode) : parseBool(env.SYNAPSE_LOCAL_MODE, true),
    apiKey: overrides.apiKey ?? (env.SYNAPSE_API_KEY || "").trim(),
    masterKey: overrides.masterKey || resolveMasterKey(env, dataDir, isMemory),
    allowLocalLlm: overrides.allowLocalLlm !== undefined ? Boolean(overrides.allowLocalLlm) : parseBool(env.SYNAPSE_ALLOW_LOCAL_LLM, true),
    rateLimitRpm: overrides.rateLimitRpm !== undefined ? Number(overrides.rateLimitRpm) : parseIntSafe(env.SYNAPSE_RATE_LIMIT_RPM, 240, 5, 100000),
    maxBodyBytes: 2 * 1024 * 1024,
  };
}
