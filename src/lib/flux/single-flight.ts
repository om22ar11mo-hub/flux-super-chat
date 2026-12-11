/**
 * Runs `task` one at a time.
 *  - Extra calls while a run is going are merged into ONE more run afterwards.
 *  - A run that hangs longer than `staleMs` (a dead connection after the phone slept) is abandoned:
 *    it stops blocking, and the next call starts a fresh run. The abandoned run is told it is stale
 *    through `isCurrent()` so it never writes old data over newer data.
 */
export function createSingleFlight(
  task: (isCurrent: () => boolean) => Promise<void>,
  staleMs = 8000,
  now: () => number = Date.now,
): () => Promise<void> {
  let busy = false
  let again = false
  let startedAt = 0
  let seq = 0
  async function run(): Promise<void> {
    if (busy) {
      if (now() - startedAt < staleMs) { again = true; return }
      // the running one is stuck: leave it behind and start a new one
    }
    const mine = ++seq
    busy = true
    again = false
    startedAt = now()
    try {
      await task(() => mine === seq)
    } finally {
      if (mine === seq) {
        busy = false
        if (again) { again = false; void run() }
      }
    }
  }
  return run
}
