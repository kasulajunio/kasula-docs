const LEVELS = { silent: 0, error: 1, warn: 2, info: 3, debug: 4 };

export function createLogger(level = "info", stream = process.stdout) {
  const threshold = LEVELS[level] ?? LEVELS.info;

  function emit(lvl, msg, meta = {}) {
    if ((LEVELS[lvl] ?? 0) > threshold || threshold === 0) return;
    const entry = {
      ts: new Date().toISOString(),
      level: lvl,
      service: "aegis-core",
      msg,
      ...meta,
    };
    try {
      stream.write(JSON.stringify(entry) + "\n");
    } catch {
      // Ignore write errors on closed streams during shutdown
    }
  }

  return {
    error: (msg, meta) => emit("error", msg, meta),
    warn: (msg, meta) => emit("warn", msg, meta),
    info: (msg, meta) => emit("info", msg, meta),
    debug: (msg, meta) => emit("debug", msg, meta),
    child(baseMeta) {
      return {
        error: (msg, meta) => emit("error", msg, { ...baseMeta, ...meta }),
        warn: (msg, meta) => emit("warn", msg, { ...baseMeta, ...meta }),
        info: (msg, meta) => emit("info", msg, { ...baseMeta, ...meta }),
        debug: (msg, meta) => emit("debug", msg, { ...baseMeta, ...meta }),
      };
    },
  };
}
