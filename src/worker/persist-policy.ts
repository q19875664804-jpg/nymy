// Persistence throttling policy for Durable Objects SQLite (free-tier quota).
//
// Free tier allows ~100k rows written/day per account. The previous policy
// checkpointed the full farm state (6 rows) every 12s while online and again
// on every player action, which burned the daily quota in hours.
//
// New policy:
// - Periodic checkpoint at most once per PERSIST_INTERVAL_MS while online.
// - Player actions only mark the state dirty; they are coalesced into the
//   next periodic checkpoint instead of forcing a full write each time.
// - Only keys whose serialized value actually changed since the last write
//   (or since load) are written back.
// - Forced checkpoints (disconnect, alarm, full reset/import) still write
//   immediately, but still skip unchanged keys.
// - Expired-session cleanup and sliding-session touches are throttled to
//   hourly instead of running on every auth request / every minute.

export const PERSIST_INTERVAL_MS = 60_000;
export const AUTH_CLEANUP_INTERVAL_MS = 3_600_000;
export const SESSION_TOUCH_INTERVAL_MS = 3_600_000;

/** Whether a (non-forced) checkpoint may run now. */
export function shouldCheckpoint(
  now: number,
  lastPersistAt: number,
  storageDirty: boolean,
  force = false,
  intervalMs: number = PERSIST_INTERVAL_MS
): boolean {
  if (force) return true;
  if (!storageDirty) return false;
  return now - lastPersistAt >= intervalMs;
}

/**
 * Entries whose serialized value differs from what is already stored.
 * `lastWritten` maps key -> serialized value last written to (or read from)
 * SQLite. Keys absent from the map count as changed.
 */
export function diffEntries(
  entries: ReadonlyArray<readonly [string, string]>,
  lastWritten: ReadonlyMap<string, string>
): Array<readonly [string, string]> {
  return entries.filter(([key, value]) => lastWritten.get(key) !== value);
}

/** Whether the expired-session DELETE scan may run now. */
export function shouldRunAuthCleanup(
  now: number,
  lastCleanupAt: number,
  intervalMs: number = AUTH_CLEANUP_INTERVAL_MS
): boolean {
  return now - lastCleanupAt >= intervalMs;
}
