/**
 * Star-count thresholds that fire a `star_milestone` event when crossed.
 * Lives outside the cron route so the crossing logic can be unit-tested
 * without a database.
 */
export const STAR_MILESTONES = [1000, 5000, 10000, 25000, 50000, 100000] as const;

/**
 * Returns the subset of `milestones` strictly crossed between `prev` and `curr`.
 * "Crossed" means `prev < milestone <= curr`. A drop in stars never fires.
 *
 * `prev === null` (first sight — no earlier snapshot) fires nothing: the
 * first measurement is a baseline, not a crossing. Firing every milestone
 * below the current count would stamp years-old milestones with today's
 * date, and a fresh database (as after the 2026-11 move to D1) would flood
 * the feed with hundreds of them.
 */
export function selectCrossedMilestones(
  prev: number | null | undefined,
  curr: number,
  milestones: readonly number[] = STAR_MILESTONES
): number[] {
  if (prev == null || curr <= prev) return [];
  return milestones.filter((m) => prev < m && curr >= m);
}
