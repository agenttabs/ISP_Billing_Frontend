import { getBillingDateKey } from "./billingDates";

export function getTodayCollectionDate() {
  return getBillingDateKey(new Date());
}

export function formatCollectionDate(collectionDate, transactionDate) {
  if (collectionDate) {
    return new Date(`${collectionDate}T00:00:00+08:00`).toLocaleDateString("en-PH", { timeZone: "Asia/Manila" });
  }
  const date = new Date(transactionDate || NaN);
  return Number.isFinite(date.getTime()) ? date.toLocaleString("en-PH") : "-";
}
