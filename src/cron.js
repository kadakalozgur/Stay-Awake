import { getDueTargets, pruneOldLogs, recordCheckResult } from "./db.js";
import { checkTarget } from "./checker.js";

const DEFAULT_CONCURRENCY = 5;
const DEFAULT_RETENTION_DAYS = 30;

async function runWithConcurrency(items, limit, workerFn) {
  const results = new Array(items.length);
  let cursor = 0;

  async function runNext() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await workerFn(items[index]);
    }
  }

  const workerCount = Math.min(limit, items.length);
  const runners = [];
  for (let i = 0; i < workerCount; i += 1) {
    runners.push(runNext());
  }
  await Promise.all(runners);
  return results;
}

export async function runScheduledChecks(env, options = {}) {
  if (!env || !env.DB) {
    return { skipped: true, reason: "DB_NOT_BOUND", checked: 0, succeeded: 0, failed: 0, pruned: 0 };
  }

  const checkFn = options.checkFn || checkTarget;
  const nowFn = options.nowFn || Date.now;
  const concurrency = Math.max(1, Math.min(5, Number(options.concurrency) || DEFAULT_CONCURRENCY));
  const retentionDays = Number(env.LOG_RETENTION_DAYS) || DEFAULT_RETENTION_DAYS;
  const nowMs = nowFn();

  const dueTargets = await getDueTargets(env.DB, nowMs);
  let succeeded = 0;
  let failed = 0;

  if (dueTargets.length > 0) {
    await runWithConcurrency(dueTargets, concurrency, async (target) => {
      try {
        const result = await checkFn(target, { nowFn });
        await recordCheckResult(env.DB, target.id, result);
        if (result.ok) {
          succeeded += 1;
        } else {
          failed += 1;
        }
      } catch {
        failed += 1;
      }
    });
  }

  const pruned = await pruneOldLogs(env.DB, retentionDays, nowFn());

  return {
    skipped: false,
    checked: dueTargets.length,
    succeeded,
    failed,
    pruned
  };
}
