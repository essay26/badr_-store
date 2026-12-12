// Africa/Cairo day boundaries (Egypt uses daylight saving, so a fixed +02:00 would be wrong in summer).
const TZ = "Africa/Cairo";

function offsetMs(utcMs: number): number {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(utcMs));
  const g = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0);
  return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - Math.floor(utcMs / 1000) * 1000;
}

/** ISO instant of 00:00 Cairo time on "YYYY-MM-DD". */
export function cairoDayStartISO(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d);
  let t = guess - offsetMs(guess);
  t = guess - offsetMs(t);
  return new Date(t).toISOString();
}

export function addDays(ymd: string, n: number): string {
  const dt = new Date(`${ymd}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}

export function cairoToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function cairoMonthStart(): string {
  return `${cairoToday().slice(0, 7)}-01`;
}

/** Cairo calendar day ("YYYY-MM-DD") of an ISO timestamp. */
export function cairoDayOf(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
