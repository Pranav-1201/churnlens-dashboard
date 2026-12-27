import { DataTable } from "@/components/Figure";
import { Section } from "@/components/Page";
import { saveRateSweep } from "@/lib/decision";
import { count, money, percent } from "@/lib/format";
import type { Outcome } from "@/lib/scenario";
import type { ValidationOof } from "@/services/api";

/** What the answer would be if more or fewer offers worked: the input nobody has measured. */
export function Sweep({ oof, outcome, lead, format = money }: {
  oof: Pick<ValidationOof, "y_true" | "probs">;
  outcome: Outcome;
  lead: string;
  format?: (amount: number) => string;
}) {
  const { value, offerCost } = outcome.economics;
  return (
    <Section title="What if fewer offers work?" lead={lead}>
      <DataTable
        caption="Decision at each success rate"
        columns={["Offers that work", "Contact from", "Customers contacted", "Expected profit", "Contacting everybody"]}
        rows={saveRateSweep(oof, value, offerCost).map((s) => [
          percent(s.save_rate, 0),
          s.contacted ? percent(s.threshold, 0) : "Nobody",
          `${count(s.contacted)} (${percent(s.contacted_share)})`,
          format(s.profit),
          format(s.contact_everybody),
        ])}
      />
    </Section>
  );
}
