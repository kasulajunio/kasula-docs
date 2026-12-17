function formatLabels(labels) {
  const entries = Object.entries(labels || {});
  if (entries.length === 0) return "";
  return (
    "{" +
    entries
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}="${String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`)
      .join(",") +
    "}"
  );
}

export function createMetricsRegistry() {
  const counters = new Map();
  const gauges = new Map();
  const help = new Map([
    ["aegis_http_requests_total", ["counter", "Total HTTP requests processed by Aegis Core"]],
    ["aegis_runs_total", ["counter", "Total workflow runs by terminal status"]],
    ["aegis_steps_total", ["counter", "Total workflow step executions by type and status"]],
    ["aegis_audit_entries_total", ["counter", "Total immutable audit ledger entries recorded"]],
    ["aegis_active_runs", ["gauge", "Currently running workflow executions"]],
    ["aegis_sse_clients", ["gauge", "Active SSE real-time telemetry subscribers"]],
    ["aegis_dlq_open", ["gauge", "Open items in the Dead-Letter Queue"]],
    ["aegis_pending_approvals", ["gauge", "Pending human-in-the-loop approvals"]],
    ["aegis_uptime_seconds", ["gauge", "Process uptime in seconds"]],
    ["aegis_memory_rss_bytes", ["gauge", "Process resident set size in bytes"]],
  ]);
  const startedAt = Date.now();

  function inc(name, labels = {}, amount = 1) {
    const key = `${name}${formatLabels(labels)}`;
    counters.set(key, { name, labels, value: (counters.get(key)?.value ?? 0) + amount });
  }

  function setGauge(name, value, labels = {}) {
    const key = `${name}${formatLabels(labels)}`;
    gauges.set(key, { name, labels, value: Number(value) || 0 });
  }

  function renderPrometheus(dynamicGauges = {}) {
    setGauge("aegis_uptime_seconds", Math.floor((Date.now() - startedAt) / 1000));
    setGauge("aegis_memory_rss_bytes", process.memoryUsage().rss);
    for (const [k, v] of Object.entries(dynamicGauges)) setGauge(k, v);

    const grouped = new Map();
    for (const item of [...counters.values(), ...gauges.values()]) {
      if (!grouped.has(item.name)) grouped.set(item.name, []);
      grouped.get(item.name).push(item);
    }

    const lines = [];
    for (const [name, items] of grouped) {
      const meta = help.get(name);
      if (meta) {
        lines.push(`# HELP ${name} ${meta[1]}`);
        lines.push(`# TYPE ${name} ${meta[0]}`);
      }
      for (const item of items) {
        lines.push(`${name}${formatLabels(item.labels)} ${item.value}`);
      }
    }
    return lines.join("\n") + "\n";
  }

  return { inc, setGauge, renderPrometheus };
}
