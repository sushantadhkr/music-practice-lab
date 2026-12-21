// Local-date helpers shared by practice history and daily streak features.

export function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseDateKey(key) {
  const [year, month, day] = String(key || "")
    .split("-")
    .map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
}

export function shiftDateKey(key, deltaDays) {
  const date = parseDateKey(key);
  if (!date) return key;
  date.setDate(date.getDate() + deltaDays);
  return localDateKey(date);
}

export function daysBetweenKeys(aKey, bKey) {
  const a = parseDateKey(aKey);
  const b = parseDateKey(bKey);
  if (!a || !b) return 0;
  return Math.round((a.getTime() - b.getTime()) / 86400000);
}

export function isDateKey(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
}

/** Consecutive active days ending today (or yesterday if today is still open). */
export function computeStreak(dateKeys, todayKey = localDateKey()) {
  const unique = new Set(
    (dateKeys || []).filter((key) => isDateKey(key)),
  );
  if (unique.size === 0) return 0;
  let cursor = unique.has(todayKey) ? todayKey : shiftDateKey(todayKey, -1);
  if (!unique.has(cursor)) return 0;
  let streak = 0;
  while (unique.has(cursor)) {
    streak += 1;
    cursor = shiftDateKey(cursor, -1);
  }
  return streak;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatDayLabel(key, todayKey = localDateKey()) {
  if (key === todayKey) return "Today";
  if (key === shiftDateKey(todayKey, -1)) return "Yesterday";
  const date = parseDateKey(key);
  if (!date) return key;
  const sameYear = date.getFullYear() === parseDateKey(todayKey)?.getFullYear();
  const base = `${MONTHS[date.getMonth()]} ${date.getDate()}`;
  return sameYear ? base : `${base}, ${date.getFullYear()}`;
}

export function formatDayTitle(key, minutes = 0) {
  const date = parseDateKey(key);
  if (!date) return key;
  const label = `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
  if (minutes > 0) {
    return `${label} — ${minutes >= 60 ? `${Math.floor(minutes / 60)}h ` : ""}${minutes % 60}m`;
  }
  return `${label} — no practice logged`;
}
