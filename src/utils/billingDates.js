const manilaCalendar = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Manila" });

export function getBillingDateKey(value) {
  if (!value) return "";
  if (typeof value === "string") {
    const day = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
    const legacy = day.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (legacy) {
      const [, month, date, year] = legacy;
      return `${year}-${month.padStart(2, "0")}-${date.padStart(2, "0")}`;
    }
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? manilaCalendar.format(date) : "";
}

export function resolveBillingAnchorDay(value, preferredDay, resetToDueDateDay = false) {
  const key = getBillingDateKey(value);
  const preferred = Number(preferredDay);
  const anchor = Number.isInteger(preferred) && preferred >= 1 && preferred <= 31 ? preferred : null;
  if (!key) return anchor;

  const [year, month, day] = key.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return !resetToDueDateDay && day === lastDay && anchor > day ? anchor : day;
}

export function addOneMonthToDate(value, preferredDay) {
  const key = getBillingDateKey(value);
  if (!key) return null;
  const [year, month, day] = key.split("-").map(Number);
  const lastDayOfNextMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  // 04:00 UTC is noon in the billing calendar in the Philippines.
  return new Date(Date.UTC(year, month, Math.min(Number(preferredDay) || day, lastDayOfNextMonth), 4));
}
