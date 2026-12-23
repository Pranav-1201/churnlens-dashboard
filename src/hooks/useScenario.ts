import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";

import {
  decide,
  parseScenario,
  SCENARIO_KEYS,
  shippedFields,
  type Outcome,
  type ParsedScenario,
  type ScenarioFields,
  type ScenarioKey,
} from "../lib/scenario";
import type { PipelineResults } from "../services/api";

export interface Scenario {
  fields: ScenarioFields;
  problems: ParsedScenario["problems"];
  /** Null while an input cannot be used, or when the results carry no predictions. */
  outcome: Outcome | null;
  changed: boolean;
  set: (key: ScenarioKey, text: string) => void;
  reset: () => void;
}

/** The part of an address that describes the visitor's inputs, to carry between pages. */
export function scenarioSearch(search: string): string {
  const from = new URLSearchParams(search);
  const kept = new URLSearchParams();
  for (const key of SCENARIO_KEYS) {
    const text = from.get(key);
    if (text !== null) kept.set(key, text);
  }
  const out = kept.toString();
  return out && `?${out}`;
}

/** The visitor's inputs, kept in the address so that a link shows the same answer. */
export function useScenario(results: PipelineResults): Scenario {
  const [params, setParams] = useSearchParams();
  const shipped = useMemo(() => shippedFields(results), [results]);
  const [value, cost, success, budget] = SCENARIO_KEYS.map((k) => params.get(k) ?? shipped[k]);

  const { problems, outcome, changed } = useMemo(() => {
    const parsed = parseScenario({ value, cost, success, budget });
    const oof = results.validation_oof;
    const { economics } = parsed;
    const asShipped =
      economics.value === results.cost_fn &&
      economics.offerCost === results.cost_fp &&
      economics.saveRate === results.save_rate;
    return {
      problems: parsed.problems,
      changed: !asShipped || parsed.budget !== 1,
      outcome:
        oof && Object.keys(parsed.problems).length === 0
          ? decide(oof, parsed, asShipped ? { range: results.decision?.interval.profit } : undefined)
          : null,
    };
  }, [results, value, cost, success, budget]);

  const set = useCallback(
    (key: ScenarioKey, text: string) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (text === shipped[key]) next.delete(key);
          else next.set(key, text);
          return next;
        },
        { replace: true, preventScrollReset: true },
      ),
    [setParams, shipped],
  );

  const reset = useCallback(
    () =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          SCENARIO_KEYS.forEach((k) => next.delete(k));
          return next;
        },
        { replace: true, preventScrollReset: true },
      ),
    [setParams],
  );

  return { fields: { value, cost, success, budget }, problems, outcome, changed, set, reset };
}
