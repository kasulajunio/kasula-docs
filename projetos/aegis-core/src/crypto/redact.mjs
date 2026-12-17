/**
 * Recursively scrubs every resolved secret value from strings, objects, and arrays
 * before persistence, logging, or SSE emission.
 */
export function redactValue(input, secretMap) {
  if (!secretMap || secretMap.size === 0) return input;
  const entries = [...secretMap.entries()]
    .filter(([, val]) => typeof val === "string" && val.length >= 3)
    .sort((a, b) => b[1].length - a[1].length);
  if (entries.length === 0) return input;

  function scrubString(str) {
    let out = str;
    for (const [name, val] of entries) {
      if (out.includes(val)) {
        out = out.split(val).join(`[REDACTED:${name}]`);
      }
      const encoded = encodeURIComponent(val);
      if (encoded !== val && out.includes(encoded)) {
        out = out.split(encoded).join(`[REDACTED:${name}]`);
      }
    }
    return out;
  }

  function walk(node, depth = 0) {
    if (depth > 20 || node === null || node === undefined) return node;
    if (typeof node === "string") return scrubString(node);
    if (Array.isArray(node)) return node.map((item) => walk(item, depth + 1));
    if (typeof node === "object") {
      const clone = {};
      for (const [k, v] of Object.entries(node)) {
        clone[scrubString(k)] = walk(v, depth + 1);
      }
      return clone;
    }
    return node;
  }

  return walk(input, 0);
}
