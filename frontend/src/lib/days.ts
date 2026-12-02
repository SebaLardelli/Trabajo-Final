export function todayKey(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addDays(key: string, days: number): string {
  const date = new Date(`${key.slice(0, 10)}T15:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function publishedYear(value: string): number {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return Number(value.slice(0, 4));
  return date.getUTCFullYear();
}

export function formatPublished(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return formatDay(value);
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${date.getUTCFullYear()}`;
}

export function formatDay(value: string): string {
  const [year, month, day] = value.slice(0, 10).split("-");
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
}
