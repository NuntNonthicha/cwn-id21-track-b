/**
 * G4 — urgent : normal = 4 : 1 pick order (DESIGN.md §3.2). Pure, no I/O.
 *
 * | queue                         | urgent_streak | pick                         |
 * |-------------------------------|---------------|------------------------------|
 * | urgent waiting + normal waiting | < 4         | urgent, streak + 1           |
 * | urgent waiting + normal waiting | >= 4        | normal, streak = 0           |
 * | urgent waiting, no normal       | any         | urgent, streak + 1 (no cap)  |
 * | no urgent waiting               | any         | normal, streak = 0           |
 *
 * "Waiting" means status = 'QUEUED' AND dispatch_seq IS NULL (never picked). Retries (dispatch_seq set) are picked
 * before G4 and do not touch the streak.
 */

export const G4_MAX_URGENT_STREAK = 4;

export interface G4State {
  urgentWaiting: boolean;
  normalWaiting: boolean;
  urgentStreak: number;
}

export interface G4Decision {
  /** null = nothing waiting. */
  pick: 'urgent' | 'normal' | null;
  nextStreak: number;
}

export function decideG4(s: G4State): G4Decision {
  const streak = Number.isFinite(s.urgentStreak) && s.urgentStreak > 0 ? Math.floor(s.urgentStreak) : 0;
  if (!s.urgentWaiting && !s.normalWaiting) return { pick: null, nextStreak: streak };
  if (s.urgentWaiting && (!s.normalWaiting || streak < G4_MAX_URGENT_STREAK)) {
    return { pick: 'urgent', nextStreak: streak + 1 };
  }
  return { pick: 'normal', nextStreak: 0 };
}

/**
 * Simulate picking a static queue to the end (used by tests and for documentation).
 * Each queue is already in enqueue_order. Returns the picked ids in data-seq order (index 0 = seq 1).
 */
export function simulateG4<T>(urgent: readonly T[], normal: readonly T[], startStreak = 0): T[] {
  const u = [...urgent];
  const n = [...normal];
  const out: T[] = [];
  let streak = startStreak;
  for (;;) {
    const d = decideG4({ urgentWaiting: u.length > 0, normalWaiting: n.length > 0, urgentStreak: streak });
    if (d.pick === null) return out;
    out.push((d.pick === 'urgent' ? u : n).shift() as T);
    streak = d.nextStreak;
  }
}
