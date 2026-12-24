import type { CustomerInput } from "@/services/api";
import { FEATURE_OPTIONS } from "@/types/api";

export const ADD_ONS = [
  "OnlineSecurity", "OnlineBackup", "DeviceProtection", "TechSupport", "StreamingTV", "StreamingMovies",
] as const;

/** The choices that make sense for an input, given the others. */
export function choices(key: string, customer: CustomerInput): string[] {
  const options = FEATURE_OPTIONS[key];
  if (key === "MultipleLines") {
    return customer.PhoneService === "No" ? ["No phone service"] : options.filter((o) => o !== "No phone service");
  }
  if ((ADD_ONS as readonly string[]).includes(key)) {
    return customer.InternetService === "No" ? ["No internet service"] : options.filter((o) => o !== "No internet service");
  }
  return options;
}

/** Change one input and move the ones that depend on it to a value that can exist. */
export function withChange(customer: CustomerInput, key: keyof CustomerInput, value: string | number): CustomerInput {
  const next = { ...customer, [key]: value } as CustomerInput;
  for (const dependent of ["MultipleLines", ...ADD_ONS] as const) {
    const allowed = choices(dependent, next);
    if (!allowed.includes(next[dependent])) next[dependent] = allowed.includes("No") ? "No" : allowed[0];
  }
  return next;
}

export type CustomerText = Record<"tenure" | "MonthlyCharges" | "TotalCharges", string>;

/** Change one number. The total follows the months and the monthly charge: in the data it is 0.7 to 1.6 times
 *  their product, and a total that contradicts them gives a probability that means nothing. */
export function withNumber(text: CustomerText, key: keyof CustomerText, value: string): CustomerText {
  const next = { ...text, [key]: value };
  const problems = customerProblems(next);
  if (key === "TotalCharges" || problems.tenure || problems.MonthlyCharges) return next;
  return { ...next, TotalCharges: String(Math.round(Number(next.tenure) * Number(next.MonthlyCharges) * 100) / 100) };
}

/** What is wrong with the typed numbers. The limits are the API's own. */
export function customerProblems(text: CustomerText): Partial<CustomerText> {
  const n = (s: string) => (s.trim() === "" ? NaN : Number(s));
  const problems: Partial<CustomerText> = {};
  const tenure = n(text.tenure);
  if (!Number.isInteger(tenure) || tenure < 0 || tenure > 72) problems.tenure = "Enter whole months from 0 to 72, the range in the data.";
  for (const key of ["MonthlyCharges", "TotalCharges"] as const) {
    const amount = n(text[key]);
    if (!(amount >= 0 && amount <= 100_000)) problems[key] = "Enter an amount from 0 to 100,000.";
  }
  return problems;
}
