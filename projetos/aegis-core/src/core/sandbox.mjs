import vm from "node:vm";

const FORBIDDEN_PATTERNS = [
  /\bconstructor\b/,
  /\b__proto__\b/,
  /\bprototype\b/,
  /\bprocess\b/,
  /\brequire\b/,
  /\bimport\b/,
  /\bglobalThis\b/,
  /\bglobal\b/,
  /\bFunction\b/,
  /\beval\b/,
  /\bReflect\b/,
  /\bProxy\b/,
  /\bWebAssembly\b/,
  /\bBuffer\b/,
];

function deepFreezeClone(val) {
  if (val === null || val === undefined || typeof val !== "object") return val;
  const cloned = JSON.parse(JSON.stringify(val));
  const freeze = (obj) => {
    if (obj && typeof obj === "object" && !Object.isFrozen(obj)) {
      Object.freeze(obj);
      for (const v of Object.values(obj)) freeze(v);
    }
    return obj;
  };
  return freeze(cloned);
}

/**
 * Evaluates a transform or condition expression inside an isolated node:vm context
 * with codeGeneration disabled, frozen JSON-cloned inputs, and a strict CPU timeout.
 *
 * NOTE (see SECURITY.md): For untrusted hostile multi-tenant workloads in production,
 * run code steps inside OS-level microVM / container isolation (e.g. Firecracker/gVisor).
 */
export function evaluateSandboxed(code, scope, timeoutMs = 400) {
  const src = String(code || "").trim();
  if (!src) throw new Error("Expressão vazia.");
  if (src.length > 8192) throw new Error("Expressão excede o limite de 8 KB.");
  for (const re of FORBIDDEN_PATTERNS) {
    if (re.test(src)) {
      throw new Error(`Identificador bloqueado pelo sandbox: ${re.source.replace(/\\b/g, "")}`);
    }
  }

  const sandbox = Object.create(null);
  sandbox.input = deepFreezeClone(scope.input ?? {});
  sandbox.steps = deepFreezeClone(scope.steps ?? {});
  sandbox.run = deepFreezeClone(scope.run ?? {});
  sandbox.now = () => new Date().toISOString();
  sandbox.clamp = (n, min, max) => Math.min(max, Math.max(min, Number(n) || 0));
  sandbox.round = (n, d = 2) => {
    const f = 10 ** Math.min(8, Math.max(0, d));
    return Math.round((Number(n) || 0) * f) / f;
  };

  const ctx = vm.createContext(sandbox, {
    name: "aegis-step-sandbox",
    codeGeneration: { strings: false, wasm: false },
  });

  // Allow either an expression or a multi-statement body using `return`
  const wrapped = /\breturn\b/.test(src) ? `(() => {\n"use strict";\n${src}\n})()` : `("use strict", (${src}))`;
  const result = vm.runInContext(wrapped, ctx, {
    timeout: Math.min(2000, Math.max(50, timeoutMs)),
    displayErrors: true,
    filename: "step.vm.js",
  });

  if (result === undefined) return null;
  // Strip any host/VM realm prototypes by round-tripping through JSON
  return JSON.parse(JSON.stringify(result));
}
