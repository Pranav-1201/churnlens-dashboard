/**
 * scenario.ts - from the four inputs a visitor sets to the decision they lead to.
 *
 * The arithmetic is decision.ts, which is checked against Python (DEC-011). This file only
 * reads the inputs, applies the contact limit and picks which range to show.
 */
import type { PipelineResults, ValidationOof } from "../services/api";
import {
  bestPoint,
  breakEven,
  contactEverybody,
  economicsProblem,
  profitCurve,
  profitRange,
  thresholdFor,
  type Economics,
  type ProfitPoint,
} from "./decision";

export const SCENARIO_KEYS = ["value", "cost", "success", "budget"] as const;
export type ScenarioKey = (typeof SCENARIO_KEYS)[number];
/** Exactly what the visitor typed. `success` and `budget` are percentages. */
export type ScenarioFields = Record<ScenarioKey, string>;

export function shippedFields(results: PipelineResults): ScenarioFields {
  return {
    value: String(results.cost_fn),
    cost: String(results.cost_fp),
    success: String(Math.round(results.save_rate * 100)),
    budget: "100",
  };
}

const number = (text: string) => (text.trim() === "" ? NaN : Number(text));

export interface ParsedScenario {
  economics: Economics;
  /** Largest share of customers that may be contacted, 0 to 1. */
  budget: number;
  problems: Partial<Record<ScenarioKey, string>>;
}

export function parseScenario(fields: ScenarioFields): ParsedScenario {
  const economics = {
    value: number(fields.value),
    offerCost: number(fields.cost),
    saveRate: number(fields.success) / 100,
  };
  const budget = number(fields.budget) / 100;
  const usable = { value: 1, offerCost: 1, saveRate: 1 };
  const problems: ParsedScenario["problems"] = {};
  const note = (key: ScenarioKey, problem: string | null) => {
    if (problem) problems[key] = problem;
  };
  note("value", economicsProblem({ ...usable, value: economics.value }));
  note("cost", economicsProblem({ ...usable, offerCost: economics.offerCost }));
  note("success", economicsProblem({ ...usable, saveRate: economics.saveRate }));
  note("budget", budget > 0 && budget <= 1 ? null : "The contact limit must be above 0% and at most 100%.");
  return { economics, budget, problems };
}

export interface Outcome {
  economics: Economics;
  customers: number;
  churners: number;
  /** Who is contacted, or null for "contact nobody". */
  point: ProfitPoint | null;
  /** True when the contact limit, not the break-even probability, sets the line. */
  limited: boolean;
  breakEven: number;
  curve: ProfitPoint[];
  /** 95% range of the profit. */
  range: [number, number] | null;
  everybody: number;
  /** True while the inputs are the ones the results were produced with. */
  shipped: boolean;
}

export function decide(
  oof: Pick<ValidationOof, "y_true" | "probs">,
  { economics, budget }: Pick<ParsedScenario, "economics" | "budget">,
  shipped?: { range?: [number, number] },
): Outcome {
  const customers = oof.probs.length;
  // The small addition undoes rounding such as 0.29 * 100 = 28.999999999999996.
  const maxContacts = Math.floor(customers * budget + 1e-9);
  const curve = profitCurve(oof, economics);
  const [line] = profitCurve(oof, economics, [thresholdFor(economics)]);
  const limited = line.contacted > maxContacts;
  const chosen = limited ? bestPoint(curve, maxContacts) : line;
  const point = chosen && chosen.contacted > 0 ? chosen : null;
  return {
    economics,
    customers,
    churners: oof.y_true.reduce((n, y) => n + y, 0),
    point,
    limited,
    breakEven: breakEven(economics),
    curve,
    range: point && ((!limited && shipped?.range) || profitRange(point, customers, economics)),
    everybody: contactEverybody(oof, economics),
    shipped: Boolean(shipped) && !limited,
  };
}

/** Customers and churners at each whole percent of churn probability, for drawing. */
export function riskBins(oof: Pick<ValidationOof, "y_true" | "probs">) {
  const bins = [...Array(100).keys()].map((percent) => ({ percent, stayed: 0, left: 0 }));
  oof.probs.forEach((p, i) => {
    const bin = bins[Math.min(99, Math.floor(p * 100 + 1e-9))];
    if (oof.y_true[i]) bin.left++;
    else bin.stayed++;
  });
  return bins;
}
