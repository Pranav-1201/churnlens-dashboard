import { useId } from "react";

import type { Scenario } from "@/hooks/useScenario";
import { CURRENCY } from "@/lib/runtime";
import type { ScenarioKey } from "@/lib/scenario";

const INPUTS: Record<ScenarioKey, { label: string; hint: string; unit: "money" | "percent"; min?: number }> = {
  value: { label: "Value of a kept customer", hint: "What you earn when someone who was leaving stays.", unit: "money" },
  cost: { label: "Cost of one offer", hint: "Paid for everyone you contact.", unit: "money" },
  success: {
    label: "Offers that work",
    hint: "An example assumption, not measured. The data holds no record of past offers.",
    unit: "percent",
    min: 5,
  },
  budget: { label: "Contact at most", hint: "Share of customers you are able to contact.", unit: "percent", min: 5 },
};

export function ScenarioInput({ scenario, name }: { scenario: Scenario; name: ScenarioKey }) {
  const id = useId();
  const { label, hint, unit, min } = INPUTS[name];
  const text = scenario.fields[name];
  const problem = scenario.problems[name];
  const change = (e: React.ChangeEvent<HTMLInputElement>) => scenario.set(name, e.target.value);
  return (
    <div>
      <label htmlFor={id} className="block font-medium">{label}</label>
      <div className="mt-2 flex items-center gap-2">
        {unit === "money" && <span aria-hidden>{CURRENCY}</span>}
        <input
          id={id}
          className="control max-w-[8rem] tabular-nums"
          inputMode="decimal"
          autoComplete="off"
          value={text}
          onChange={change}
          aria-invalid={problem ? true : undefined}
          aria-describedby={`${id}-hint${problem ? ` ${id}-problem` : ""}`}
        />
        {unit === "percent" && <span aria-hidden>%</span>}
      </div>
      {unit === "percent" && (
        <input
          type="range"
          aria-label={`${label}, slider`}
          className="mt-3 block h-6 w-full accent-primary"
          min={min}
          max={100}
          step={5}
          value={Number(text) || 0}
          onChange={change}
        />
      )}
      {problem && <p id={`${id}-problem`} role="alert" className="mt-2 text-sm font-medium text-risk">{problem}</p>}
      <p id={`${id}-hint`} className="mt-2 text-sm text-muted-foreground">{hint}</p>
    </div>
  );
}
