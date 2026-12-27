import { CURRENCY } from "./runtime";

/** Whole currency units, with the sign before the symbol: -$1,456. */
export function money(amount: number): string {
  const whole = Math.round(amount);
  return `${whole < 0 ? "-" : ""}${CURRENCY}${Math.abs(whole).toLocaleString("en-US")}`;
}

/** An amount in a currency this site does not know: no symbol, and cents while they matter. */
export function plainAmount(amount: number): string {
  const digits = Math.abs(amount) < 100 && !Number.isInteger(amount) ? 2 : 0;
  const text = amount.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return /[1-9]/.test(text) ? text : "0";
}

export const percent = (share: number, digits = 1) => `${(share * 100).toFixed(digits)}%`;

/** Said wherever the offer success rate is shown (DEC-021). */
export const SAVE_RATE_NOTE = "Example assumption, not measured: this dataset holds no record of past offers.";

export const count = (n: number) => n.toLocaleString("en-US");
