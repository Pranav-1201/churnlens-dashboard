import { count, money, percent } from "@/lib/format";
import type { Outcome } from "@/lib/scenario";

/** The decision in words: who to contact, what it earns and how sure that is. */
export function Answer({ outcome, format = money }: { outcome: Outcome; format?: (amount: number) => string }) {
  const { point, customers, churners, range, everybody, limited, breakEven, economics } = outcome;
  if (!point) {
    return (
      <div aria-live="polite">
        <p className="font-serif text-3xl font-semibold sm:text-4xl">Contact nobody.</p>
        <p className="mt-3 max-w-prose text-muted-foreground">
          {limited
            ? "The contact limit is too small for any group of customers to be reached."
            : breakEven === Infinity
              ? `An offer costs ${format(economics.offerCost)} and is expected to bring back at most ${format(economics.saveRate * economics.value)}, so it loses money on every customer.`
              : "No customer's churn probability is high enough for an offer to pay for itself."}
        </p>
      </div>
    );
  }
  return (
    <div aria-live="polite">
      <p className="font-serif text-3xl font-semibold leading-tight sm:text-4xl">
        Contact {count(point.contacted)} of {count(customers)} customers.
      </p>
      <p className="mt-3 max-w-prose text-lg">
        Expected profit <strong className="tabular-nums">{format(point.profit)}</strong>
        {range && <>, likely between <span className="tabular-nums">{format(range[0])}</span> and <span className="tabular-nums">{format(range[1])}</span></>}.
        {" "}Contacting everybody would {everybody < 0 ? "lose" : "earn"} <span className="tabular-nums">{format(Math.abs(everybody))}</span>.
      </p>
      <p className="mt-3 max-w-prose text-muted-foreground">
        That is {percent(point.contacted_share)} of customers, and it reaches {count(point.tp)} of the {count(churners)} who
        were leaving.{" "}
        {limited
          ? `Your contact limit sets the line at ${percent(point.threshold, 0)}. Without it, everyone from ${percent(breakEven)} would be worth contacting.`
          : `An offer pays for itself from a churn probability of ${percent(breakEven)}.`}
      </p>
    </div>
  );
}

export function RangeNote() {
  return (
    <p className="mt-4 max-w-prose text-sm text-muted-foreground">
      The range covers a different mix of customers, 95% of the time. It does not cover a wrong success rate, or a
      model trained on other data; both would widen it.
    </p>
  );
}
