import { sameDirectory } from './claim.js'
import { isClaimHeld, takeClaim } from './claims.js'
import { pendingEntries } from './pending.js'
import type { Context } from './system.js'
import type { SnapshotEntry } from './types.js'

export type ChooseEntry = (entries: SnapshotEntry[]) => Promise<SnapshotEntry | undefined>

export const resumeCandidates = (context: Context, tabCwd: string): SnapshotEntry[] =>
  pendingEntries(context)
    .filter((entry) => sameDirectory(entry.launch_cwd, tabCwd) || sameDirectory(entry.cwd, tabCwd))
    .filter((entry) => isClaimHeld(context.paths.claimsDir, entry.session_id, context.nowSeconds()) === false)
    .sort((first, second) => second.started_at - first.started_at)

export async function claimResumeEntry(
  context: Context,
  candidates: SnapshotEntry[],
  choose: ChooseEntry,
): Promise<SnapshotEntry | undefined> {
  const [first] = candidates
  if (first === undefined) {
    return undefined
  }
  const chosen = candidates.length === 1 ? first : await choose(candidates)
  if (chosen === undefined) {
    return undefined
  }
  if (takeClaim(context.paths.claimsDir, chosen.session_id, context.nowSeconds())) {
    return chosen
  }
  return claimResumeEntry(
    context,
    candidates.filter((entry) => entry.session_id !== chosen.session_id),
    choose,
  )
}
