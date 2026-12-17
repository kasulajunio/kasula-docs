import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(__dirname, "..");

function parseBool(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).trim().toLowerCase());
}

function parseIntSafe(value, fallback, min = 1, max = Number.MAX_SAFE_INTEGER) {
  const n = Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function resolveMasterKey(env, dataDir, isMemoryDb) {
  if (env.AEGIS_MASTER_KEY && env.AEGIS_MASTER_KEY.trim().length >= 16) {
    return env.AEGIS_MASTER_KEY.trim();
  }
  if (isMemoryDb) {
    return crypto.randomBytes(32).toString("hex");
  }
  const keyFile = path.join(dataDir, ".master.key");
  if (fs.existsSync(keyFile)) {
    const existing = fs.readFileSync(keyFile, "utf8").trim();
    if (existing.length >= 32) return existing;
  }
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const generated = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(keyFile, generated + "\n", { mode: 0o600 });
  return generated;
}

export function loadConfig(overrides = {}) {
  const env = { ...process.env, ...overrides };
  const dataDir = path.resolve(PROJECT_ROOT, env.AEGIS_DATA_DIR || "./data");
  const rawDbPath = overrides.dbPath ?? env.AEGIS_DB_PATH ?? path.join(dataDir, "aegis.db");
  const isMemoryDb = rawDbPath === ":memory:";
  const dbPath = isMemoryDb ? ":memory:" : path.resolve(PROJECT_ROOT, rawDbPath);
  if (!isMemoryDb) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const masterKey = overrides.masterKey || resolveMasterKey(env, dataDir, isMemoryDb);
  const jwtSecret =
    overrides.jwtSecret ||
    env.AEGIS_JWT_SECRET?.trim() ||
    Buffer.from(
      crypto.hkdfSync("sha256", Buffer.from(masterKey, "utf8"), Buffer.from("aegis-core-salt-v1"), Buffer.from("jwt-signing"), 32)
    ).toString("hex");

  const allowlist = String(env.AEGIS_HTTP_ALLOWLIST || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  return {
    version: "1.0.0",
    env: env.AEGIS_ENV || env.NODE_ENV || "development",
    host: overrides.host ?? env.AEGIS_HOST ?? "0.0.0.0",
    port: overrides.port !== undefined ? Number(overrides.port) : parseIntSafe(env.AEGIS_PORT, 8080, 0, 65535),
    dataDir,
    dbPath,
    publicDir: path.join(PROJECT_ROOT, "public"),
    logLevel: (overrides.logLevel ?? env.AEGIS_LOG_LEVEL ?? "info").toLowerCase(),
    masterKey,
    jwtSecret,
    sessionTtlSec: parseIntSafe(env.AEGIS_SESSION_TTL_SEC, 28800, 60, 60 * 60 * 24 * 30),
    demoMode: overrides.demoMode !== undefined ? Boolean(overrides.demoMode) : parseBool(env.AEGIS_DEMO_MODE, false),
    allowLoopbackSandbox:
      overrides.allowLoopbackSandbox !== undefined
        ? Boolean(overrides.allowLoopbackSandbox)
        : parseBool(env.AEGIS_ALLOW_LOOPBACK_SANDBOX, false),
    httpAllowlist: allowlist,
    maxConcurrency: parseIntSafe(env.AEGIS_MAX_CONCURRENCY, 8, 1, 64),
    rateLimitRpm:
      overrides.rateLimitRpm !== undefined ? Number(overrides.rateLimitRpm) : parseIntSafe(env.AEGIS_RATE_LIMIT_RPM, 300, 5, 100000),
    schedulerIntervalMs: overrides.schedulerIntervalMs ?? parseIntSafe(env.AEGIS_SCHEDULER_INTERVAL_MS, 5000, 500, 60000),
    enableScheduler: overrides.enableScheduler !== undefined ? Boolean(overrides.enableScheduler) : true,
    maxBodyBytes: parseIntSafe(env.AEGIS_MAX_BODY_BYTES, 1024 * 1024, 4096, 10 * 1024 * 1024),
    stepTimeoutMs: parseIntSafe(env.AEGIS_STEP_TIMEOUT_MS, 15000, 500, 300000),
  };
}
