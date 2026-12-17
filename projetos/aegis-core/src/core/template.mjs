const EXPR_RE = /\{\{\s*([a-zA-Z0-9_.:-]+)\s*\}\}/g;
const FULL_EXPR_RE = /^\{\{\s*([a-zA-Z0-9_.:-]+)\s*\}\}$/;

function getPath(obj, parts) {
  let curr = obj;
  for (const part of parts) {
    if (curr === null || curr === undefined) return undefined;
    if (part === "__proto__" || part === "constructor" || part === "prototype") return undefined;
    curr = curr[part];
  }
  return curr;
}

/**
 * Resolves {{input.foo}}, {{steps.bar.output.baz}}, {{secret.NAME}}, {{secret.namespace:NAME}}, {{run.id}}
 * inside strings, arrays, and nested objects.
 */
export function resolveTemplates(value, scope, resolveSecret) {
  function evalToken(token) {
    if (token.startsWith("secret.")) {
      const ref = token.slice("secret.".length);
      const val = resolveSecret(ref);
      return val;
    }
    const parts = token.split(".");
    return getPath(scope, parts);
  }

  function walk(node, depth = 0) {
    if (depth > 20 || node === null || node === undefined) return node;
    if (typeof node === "string") {
      const exact = node.match(FULL_EXPR_RE);
      if (exact) {
        const resolved = evalToken(exact[1]);
        return resolved === undefined ? null : resolved;
      }
      return node.replace(EXPR_RE, (_m, token) => {
        const resolved = evalToken(token);
        if (resolved === undefined || resolved === null) return "";
        return typeof resolved === "object" ? JSON.stringify(resolved) : String(resolved);
      });
    }
    if (Array.isArray(node)) return node.map((item) => walk(item, depth + 1));
    if (typeof node === "object") {
      const out = {};
      for (const [k, v] of Object.entries(node)) {
        out[k] = walk(v, depth + 1);
      }
      return out;
    }
    return node;
  }

  return walk(value, 0);
}
