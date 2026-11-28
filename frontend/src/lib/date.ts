const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (value: number) => String(value).padStart(2, "0");

/** Local calendar date as `YYYY-MM-DD` (not UTC, so "today" matches the user's clock). */
export function toISODate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayISO(): string {
  return toISODate(new Date());
}

/** True for a real calendar date in `YYYY-MM-DD` form (rejects e.g. `2025-02-30`). */
export function isValidISODate(value: string): boolean {
  const match = ISO_DATE.exec(value);

  if (!match) {
    return false;
  }

  const [, year, month, day] = match.map(Number);
  const date = new Date(year, month - 1, day);

  return (
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
  );
}

/** Parses `YYYY-MM-DD` as a local date, or any other date string as usual. */
function toDate(value: string): Date | null {
  const match = ISO_DATE.exec(value);
  const date = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

/** "5 Dec 2026" */
export function formatDate(value: string): string {
  const date = toDate(value);
  return date
    ? date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    : value;
}

/** "5 Dec" */
export function formatShortDate(value: string): string {
  const date = toDate(value);
  return date ? date.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : value;
}

/** "14:05" */
export function formatTime(value: string): string {
  const date = toDate(value);
  return date ? date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "";
}

/** "Sent just now", "Sent 5 min ago", "Sent yesterday", "Sent 12 Jun". */
export function formatSent(value: string, now: Date = new Date()): string {
  const relative = formatRelativeTime(value, now);
  const lead = relative === "Just now" || relative === "Yesterday" ? relative.toLowerCase() : relative;
  return relative ? `Sent ${lead}` : "";
}

/** "Just now", "5 min ago", "3 h ago", "Yesterday", then "5 Dec". */
export function formatRelativeTime(value: string, now: Date = new Date()): string {
  const date = toDate(value);

  if (!date) {
    return "";
  }

  const minutes = Math.floor((now.getTime() - date.getTime()) / 60000);

  if (minutes < 1) {
    return "Just now";
  }

  if (minutes < 60) {
    return `${minutes} min ago`;
  }

  if (minutes < 60 * 24 && date.getDate() === now.getDate()) {
    return `${Math.floor(minutes / 60)} h ago`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (toISODate(date) === toISODate(yesterday)) {
    return "Yesterday";
  }

  return formatShortDate(toISODate(date));
}
