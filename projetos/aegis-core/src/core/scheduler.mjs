import { nowIso } from "../db/database.mjs";

export function createScheduler({ db, engine, logger, intervalMs = 5000 }) {
  let timer = null;

  function tick() {
    const now = nowIso();
    const due = db
      .prepare(`
        SELECT s.*, w.is_enabled AS wf_enabled
        FROM schedules s JOIN workflows w ON w.id = s.workflow_id
        WHERE s.is_enabled = 1 AND s.next_run_at <= ?
      `)
      .all(now);

    for (const sched of due) {
      const nextRunAt = new Date(Date.now() + Number(sched.interval_sec) * 1000).toISOString();
      db.prepare("UPDATE schedules SET last_run_at = ?, next_run_at = ? WHERE id = ?").run(now, nextRunAt, sched.id);
      if (!sched.wf_enabled) continue;
      try {
        engine.startRun({
          tenantId: sched.tenant_id,
          workflowId: sched.workflow_id,
          input: JSON.parse(sched.input_json || "{}"),
          triggerType: "schedule",
          triggerRef: sched.id,
          actor: { id: "system:scheduler", label: `schedule:${sched.name}` },
        });
      } catch (err) {
        logger?.warn("schedule_trigger_failed", { scheduleId: sched.id, error: err?.message });
      }
    }
  }

  function start() {
    if (timer) return;
    timer = setInterval(tick, intervalMs);
    timer.unref?.();
  }

  function stop() {
    if (!timer) return;
    clearInterval(timer);
    timer = null;
  }

  return { start, stop, tick };
}
