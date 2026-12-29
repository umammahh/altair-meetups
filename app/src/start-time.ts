import { latestStart, START_TOO_FAR } from '@altair/contract';

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** What a new meetup starts with: this time tomorrow, on the hour. */
export function tomorrow(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, now.getHours());
}

/** The picked day, at the time already chosen. */
export const withDate = (current: Date, picked: Date) =>
  new Date(picked.getFullYear(), picked.getMonth(), picked.getDate(), current.getHours(), current.getMinutes());

/** The picked time, on the day already chosen. Pickers can return another day with it. */
export const withTime = (current: Date, picked: Date) =>
  new Date(current.getFullYear(), current.getMonth(), current.getDate(), picked.getHours(), picked.getMinutes());

/** The date picker limits the days, but on the first and last day the time matters too. */
export function startProblem(startsAt: Date, now = new Date()) {
  if (startsAt <= now) return 'That time has already passed. Pick a later one.';
  return startsAt > latestStart(now) ? START_TOO_FAR : undefined;
}
