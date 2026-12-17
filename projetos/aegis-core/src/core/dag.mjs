import crypto from "node:crypto";

export const VALID_NODE_TYPES = new Set([
  "transform",
  "condition",
  "http",
  "crypto",
  "delay",
  "approval",
  "kv",
  "notify",
]);

const NODE_ID_RE = /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/;

/**
 * Validates a workflow DAG definition using Kahn's algorithm for cycle detection.
 * Returns normalized definition + topological order + adjacency maps + checksum.
 */
export function validateDag(rawDef) {
  const errors = [];
  if (!rawDef || typeof rawDef !== "object" || Array.isArray(rawDef)) {
    return { ok: false, errors: ["A definição do workflow deve ser um objeto JSON."] };
  }
  if (!Array.isArray(rawDef.nodes) || rawDef.nodes.length === 0) {
    return { ok: false, errors: ["O workflow precisa conter pelo menos 1 nó em 'nodes'."] };
  }
  if (rawDef.nodes.length > 80) {
    return { ok: false, errors: ["O workflow excede o limite de 80 nós por versão."] };
  }

  const nodeMap = new Map();
  const normalizedNodes = [];

  for (let i = 0; i < rawDef.nodes.length; i++) {
    const n = rawDef.nodes[i];
    if (!n || typeof n !== "object") {
      errors.push(`Nó #${i} inválido.`);
      continue;
    }
    const id = String(n.id || "").trim();
    if (!NODE_ID_RE.test(id)) {
      errors.push(`ID de nó inválido '${id}' (use letras, números, _ ou -, iniciando por letra).`);
      continue;
    }
    if (nodeMap.has(id)) {
      errors.push(`ID de nó duplicado: '${id}'.`);
      continue;
    }
    const type = String(n.type || "").trim();
    if (!VALID_NODE_TYPES.has(type)) {
      errors.push(`Nó '${id}' possui tipo inválido '${type}'. Tipos suportados: ${[...VALID_NODE_TYPES].join(", ")}.`);
      continue;
    }
    const dependsOn = Array.isArray(n.dependsOn) ? [...new Set(n.dependsOn.map(String))] : [];
    const retry = n.retry && typeof n.retry === "object"
      ? {
          maxAttempts: Math.min(10, Math.max(1, Number.parseInt(n.retry.maxAttempts ?? 1, 10) || 1)),
          backoffMs: Math.min(30000, Math.max(50, Number.parseInt(n.retry.backoffMs ?? 300, 10) || 300)),
          maxBackoffMs: Math.min(60000, Math.max(100, Number.parseInt(n.retry.maxBackoffMs ?? 5000, 10) || 5000)),
        }
      : { maxAttempts: 1, backoffMs: 300, maxBackoffMs: 5000 };

    const norm = {
      id,
      name: String(n.name || id).trim().slice(0, 80),
      type,
      dependsOn,
      config: n.config && typeof n.config === "object" ? n.config : {},
      retry,
      timeoutMs: n.timeoutMs ? Math.min(60000, Math.max(100, Number(n.timeoutMs) || 10000)) : undefined,
      when: n.when ?? undefined,
      runIfSkipped: Boolean(n.runIfSkipped),
      position:
        n.position && typeof n.position.x === "number" && typeof n.position.y === "number"
          ? { x: Math.round(n.position.x), y: Math.round(n.position.y) }
          : undefined,
    };
    nodeMap.set(id, norm);
    normalizedNodes.push(norm);
  }

  if (errors.length > 0) return { ok: false, errors };

  // Build adjacency & check missing dependencies
  const inDegree = new Map();
  const dependents = new Map();
  for (const n of normalizedNodes) {
    inDegree.set(n.id, 0);
    dependents.set(n.id, []);
  }
  for (const n of normalizedNodes) {
    for (const dep of n.dependsOn) {
      if (dep === n.id) {
        errors.push(`Auto-dependência detectada no nó '${n.id}'.`);
        continue;
      }
      if (!nodeMap.has(dep)) {
        errors.push(`Nó '${n.id}' depende do nó inexistente '${dep}'.`);
        continue;
      }
      dependents.get(dep).push(n.id);
      inDegree.set(n.id, inDegree.get(n.id) + 1);
    }
    if (n.when && typeof n.when === "object" && n.when.node && !nodeMap.has(n.when.node)) {
      errors.push(`Condição 'when' do nó '${n.id}' referencia nó inexistente '${n.when.node}'.`);
    }
  }
  if (errors.length > 0) return { ok: false, errors };

  // Kahn's topological sort
  const queue = [];
  const levels = new Map();
  for (const [id, deg] of inDegree) {
    if (deg === 0) {
      queue.push(id);
      levels.set(id, 0);
    }
  }

  const order = [];
  while (queue.length > 0) {
    const curr = queue.shift();
    order.push(curr);
    const currLevel = levels.get(curr);
    for (const next of dependents.get(curr)) {
      levels.set(next, Math.max(levels.get(next) ?? 0, currLevel + 1));
      const newDeg = inDegree.get(next) - 1;
      inDegree.set(next, newDeg);
      if (newDeg === 0) queue.push(next);
    }
  }

  if (order.length !== normalizedNodes.length) {
    const cycleNodes = normalizedNodes.filter((n) => !order.includes(n.id)).map((n) => n.id);
    return {
      ok: false,
      errors: [`Ciclo detectado no DAG envolvendo os nós: ${cycleNodes.join(", ")}. Workflows devem ser acíclicos.`],
    };
  }

  // Auto-layout nodes missing explicit coordinates
  const byLevel = new Map();
  for (const id of order) {
    const lvl = levels.get(id);
    if (!byLevel.has(lvl)) byLevel.set(lvl, []);
    byLevel.get(lvl).push(id);
  }
  for (const [lvl, ids] of byLevel) {
    ids.forEach((id, idx) => {
      const node = nodeMap.get(id);
      if (!node.position) {
        node.position = {
          x: 60 + lvl * 270,
          y: 60 + idx * 130 + (ids.length === 1 && lvl > 0 ? 50 : 0),
        };
      }
    });
  }

  const definition = {
    schemaVersion: 1,
    defaultInput: rawDef.defaultInput && typeof rawDef.defaultInput === "object" ? rawDef.defaultInput : {},
    nodes: normalizedNodes,
  };
  const checksum = crypto.createHash("sha256").update(JSON.stringify(definition)).digest("hex").slice(0, 16);

  return { ok: true, definition, order, nodeMap, dependents, checksum };
}

export function getDownstreamSet(definition, seedNodeIds) {
  const dependents = new Map();
  for (const n of definition.nodes) dependents.set(n.id, []);
  for (const n of definition.nodes) {
    for (const dep of n.dependsOn || []) {
      dependents.get(dep)?.push(n.id);
    }
  }
  const visited = new Set();
  const stack = [...seedNodeIds];
  while (stack.length > 0) {
    const curr = stack.pop();
    if (visited.has(curr)) continue;
    visited.add(curr);
    for (const next of dependents.get(curr) || []) {
      if (!visited.has(next)) stack.push(next);
    }
  }
  return visited;
}
