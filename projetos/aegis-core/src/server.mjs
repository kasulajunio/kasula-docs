import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { loadConfig } from "./config.mjs";
import { createLogger } from "./logger.mjs";
import { AppError } from "./errors.mjs";
import { createKms } from "./crypto/kms.mjs";
import { openDatabase } from "./db/database.mjs";
import { runMigrations } from "./db/migrations.mjs";
import { seedDemoData } from "./db/seed.mjs";
import { createMetricsRegistry } from "./core/metrics.mjs";
import { createEventBus } from "./core/event-bus.mjs";
import { createAuditLedger } from "./core/audit.mjs";
import { createRateLimiter } from "./core/rate-limit.mjs";
import { createCircuitBreakerRegistry } from "./core/circuit-breaker.mjs";
import { createWorkflowEngine } from "./core/engine.mjs";
import { createScheduler } from "./core/scheduler.mjs";
import { createRouter } from "./api/router.mjs";
import { registerRoutes } from "./api/routes.mjs";
import { getClientIp, MIME_TYPES, sendJson, setSecurityHeaders } from "./api/http-utils.mjs";

export async function createAegisServer(overrides = {}) {
  const config = loadConfig(overrides);
  const logger = createLogger(config.logLevel);
  const db = openDatabase(config.dbPath);
  const migrations = runMigrations(db);
  const kms = createKms(config.masterKey);
  const metrics = createMetricsRegistry();
  const eventBus = createEventBus(metrics);
  const audit = createAuditLedger(db, metrics, eventBus);
  const rateLimiter = createRateLimiter({ rpm: config.rateLimitRpm });
  const circuitBreakers = createCircuitBreakerRegistry({ failureThreshold: 3, cooldownMs: 15000 });
  const internalSandboxToken = crypto.randomBytes(24).toString("hex");

  let boundPort = config.port;
  const engine = createWorkflowEngine({
    db,
    kms,
    audit,
    metrics,
    eventBus,
    circuitBreakers,
    config,
    logger,
    getServerPort: () => boundPort,
    internalSandboxToken,
  });
  const scheduler = createScheduler({ db, engine, logger, intervalMs: config.schedulerIntervalMs });

  if (config.demoMode) {
    seedDemoData({ db, kms, audit });
  }

  const router = createRouter();
  registerRoutes(router, { db, config, kms, audit, metrics, eventBus, circuitBreakers, engine, internalSandboxToken });

  function serveStatic(req, res, pathname) {
    let rel = pathname === "/" ? "/index.html" : pathname;
    try {
      rel = decodeURIComponent(rel);
    } catch {
      return sendJson(res, 400, { error: { code: "BAD_REQUEST", message: "Caminho inválido." } });
    }
    const safePath = path.resolve(config.publicDir, "." + rel);
    if (!safePath.startsWith(config.publicDir + path.sep) && safePath !== config.publicDir) {
      return sendJson(res, 403, { error: { code: "FORBIDDEN", message: "Acesso negado." } });
    }
    let filePath = safePath;
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      // SPA fallback for browser navigation routes (excluding /api and /hooks)
      if (!pathname.startsWith("/api/") && !pathname.startsWith("/hooks/") && !path.extname(pathname)) {
        filePath = path.join(config.publicDir, "index.html");
      } else {
        return sendJson(res, 404, { error: { code: "NOT_FOUND", message: "Recurso não encontrado." } });
      }
    }
    const ext = path.extname(filePath).toLowerCase();
    res.statusCode = 200;
    res.setHeader("Content-Type", MIME_TYPES[ext] || "application/octet-stream");
    res.setHeader("Cache-Control", ext === ".html" ? "no-cache" : "public, max-age=300");
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(filePath).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    const t0 = performance.now();
    const requestId = String(req.headers["x-request-id"] || `req_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`);
    res.setHeader("X-Request-Id", requestId);
    setSecurityHeaders(res);

    const ip = getClientIp(req);
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;

    res.on("finish", () => {
      metrics.inc("aegis_http_requests_total", { method: req.method, status: String(res.statusCode) });
      if (pathname.startsWith("/api/") || pathname.startsWith("/hooks/")) {
        logger.debug("http_request", {
          requestId,
          method: req.method,
          path: pathname,
          status: res.statusCode,
          durationMs: Math.round((performance.now() - t0) * 100) / 100,
          ip,
        });
      }
    });

    try {
      // Rate-limit API & webhook calls (skip internal loopback sandbox calls with valid token)
      const isInternal = req.headers["x-aegis-internal-token"] === internalSandboxToken;
      if (!isInternal && (pathname.startsWith("/api/") || pathname.startsWith("/hooks/")) && pathname !== "/api/v1/events") {
        const authPrefix = (req.headers.authorization || "").slice(0, 24);
        const rlKey = authPrefix ? `tok:${authPrefix}` : `ip:${ip}`;
        const rl = rateLimiter.consume(rlKey);
        res.setHeader("X-RateLimit-Limit", String(rl.limit));
        res.setHeader("X-RateLimit-Remaining", String(rl.remaining));
        res.setHeader("X-RateLimit-Reset", String(rl.resetSec));
        if (!rl.allowed) {
          res.setHeader("Retry-After", String(rl.retryAfterSec));
          return sendJson(res, 429, {
            error: { code: "RATE_LIMITED", message: "Limite de requisições excedido. Tente novamente em instantes.", retryAfterSec: rl.retryAfterSec },
          });
        }
      }

      const matched = router.match(req.method || "GET", pathname);
      if (matched) {
        await matched.handler({ req, res, url, params: matched.params, ip, requestId });
        return;
      }

      if (req.method === "GET" || req.method === "HEAD") {
        return serveStatic(req, res, pathname);
      }

      sendJson(res, 404, { error: { code: "NOT_FOUND", message: `Rota não encontrada: ${req.method} ${pathname}` } });
    } catch (err) {
      if (res.headersSent) {
        try {
          res.end();
        } catch {
          // ignore
        }
        return;
      }
      if (err instanceof AppError) {
        return sendJson(res, err.status, {
          error: { code: err.code, message: err.message, details: err.details, requestId },
        });
      }
      logger.error("unhandled_route_error", { requestId, path: pathname, error: err?.message, stack: err?.stack });
      sendJson(res, 500, {
        error: { code: "INTERNAL_ERROR", message: "Erro interno inesperado.", requestId },
      });
    }
  });

  async function start() {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(config.port, config.host, () => {
        server.off("error", reject);
        const addr = server.address();
        boundPort = typeof addr === "object" && addr ? addr.port : config.port;
        resolve();
      });
    });
    if (config.enableScheduler) scheduler.start();
    logger.info("server_started", {
      host: config.host,
      port: boundPort,
      dbPath: config.dbPath,
      migrationsApplied: migrations,
      demoMode: config.demoMode,
      allowLoopbackSandbox: config.allowLoopbackSandbox,
      kmsFingerprint: kms.fingerprint,
    });
    return { host: config.host, port: boundPort, url: `http://127.0.0.1:${boundPort}` };
  }

  async function close() {
    scheduler.stop();
    await engine.shutdown();
    await new Promise((resolve) => server.close(() => resolve()));
    try {
      db.close();
    } catch {
      // ignore if already closed
    }
    logger.info("server_stopped");
  }

  return {
    server,
    config,
    db,
    kms,
    audit,
    engine,
    circuitBreakers,
    metrics,
    eventBus,
    start,
    close,
    get port() {
      return boundPort;
    },
  };
}
