const DAY_MS = 86_400_000;

/** Accepts only real YYYY-MM-DD calendar dates (Date.parse alone normalizes invalid days). */
export function isValidDateInput(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Rental period is start-inclusive and end-exclusive, so Jan 10 to Jan 13 is three days. */
export function rentalDays(startDate: string, endDate: string): number {
  if (!isValidDateInput(startDate) || !isValidDateInput(endDate) || endDate <= startDate) return 0;
  const start = Date.parse(`${startDate}T00:00:00.000Z`);
  const end = Date.parse(`${endDate}T00:00:00.000Z`);
  const days = (end - start) / DAY_MS;
  return Number.isInteger(days) && days > 0 ? days : 0;
}

/** End-exclusive overlap: adjacent bookings (end === next start) do not conflict. */
export function dateRangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart < bEnd && aEnd > bStart;
}

export function localDateInputValue(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function daysBetweenDateInputs(fromDate: string, toDate: string): number {
  if (!isValidDateInput(fromDate) || !isValidDateInput(toDate)) return 0;
  return (Date.parse(`${toDate}T00:00:00.000Z`) - Date.parse(`${fromDate}T00:00:00.000Z`)) / DAY_MS;
}
