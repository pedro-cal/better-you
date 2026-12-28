const WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS_SCAN = 3650; // 10 years safety cap

function parseUtcNoon(iso: string): Date | null {
  if (!ISO_DATE_RE.test(iso)) return null;
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

function formatUtcIso(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function allowedDaySet(isDaily: boolean, allowedWeekdays: string[]): Set<number> | null {
  if (isDaily || allowedWeekdays.length === 0) return null; // every day
  const set = new Set<number>();
  for (const w of allowedWeekdays) {
    const idx = WEEKDAY_MAP[w.slice(0, 3).toLowerCase()];
    if (idx !== undefined) set.add(idx);
  }
  return set.size > 0 ? set : null;
}

export function countOccurrencesBetween(
  startIso: string,
  targetIso: string,
  isDaily: boolean,
  allowedWeekdays: string[],
): number | null {
  const start = parseUtcNoon(startIso);
  const end = parseUtcNoon(targetIso);
  if (!start || !end || end.getTime() < start.getTime()) return null;

  const days = allowedDaySet(isDaily, allowedWeekdays);
  let count = 0;
  const cur = new Date(start.getTime());
  let scanned = 0;

  while (cur.getTime() <= end.getTime() && scanned < MAX_DAYS_SCAN) {
    if (days === null || days.has(cur.getUTCDay())) {
      count += 1;
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
    scanned += 1;
  }

  return count;
}

export function addDurationToIsoDate(
  startIso: string,
  amount: number,
  unit: "days" | "weeks" | "months",
): string | null {
  const start = parseUtcNoon(startIso);
  if (!start || !Number.isFinite(amount) || amount < 0) return null;
  const cur = new Date(start.getTime());
  if (unit === "days") cur.setUTCDate(cur.getUTCDate() + Math.floor(amount));
  if (unit === "weeks") cur.setUTCDate(cur.getUTCDate() + Math.floor(amount) * 7);
  if (unit === "months") cur.setUTCMonth(cur.getUTCMonth() + Math.floor(amount));
  return formatUtcIso(cur);
}

export function computeTargetDateForOccurrences(
  startIso: string,
  targetOccurrences: number,
  isDaily: boolean,
  allowedWeekdays: string[],
): string | null {
  if (!Number.isFinite(targetOccurrences) || targetOccurrences < 1) return null;
  const start = parseUtcNoon(startIso);
  if (!start) return null;

  const needed = Math.floor(targetOccurrences);
  const days = allowedDaySet(isDaily, allowedWeekdays);
  let count = 0;
  const cur = new Date(start.getTime());
  let scanned = 0;

  while (scanned < MAX_DAYS_SCAN) {
    if (days === null || days.has(cur.getUTCDay())) {
      count += 1;
      if (count === needed) return formatUtcIso(cur);
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
    scanned += 1;
  }

  return null;
}
