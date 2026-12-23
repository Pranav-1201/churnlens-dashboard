import { useState } from "react";

import { Answer, RangeNote } from "@/components/Answer";
import { DataTable, Figure } from "@/components/Figure";
import { Page, Section } from "@/components/Page";
import { ProfitChart } from "@/components/ProfitChart";
import { RiskStrip } from "@/components/RiskStrip";
import { ScenarioInput } from "@/components/ScenarioInputs";
import { WithResults } from "@/components/WithResults";
import { useScenario, type Scenario } from "@/hooks/useScenario";
import { saveRateSweep } from "@/lib/decision";
import { count, money, percent } from "@/lib/format";
import { SCENARIO_KEYS, type Outcome } from "@/lib/scenario";
import type { PipelineResults, ValidationOof } from "@/services/api";

function Actions({ scenario }: { scenario: Scenario }) {
  const [note, setNote] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setNote("Link copied. It opens with these inputs.");
    } catch {
      setNote("The browser blocked copying. The address bar holds the same link.");
    }
  };
  return (
    <div className="print:hidden">
      <div className="flex flex-wrap gap-3">
        <button type="button" className="button-quiet" onClick={() => void copy()}>Copy link</button>
        <button type="button" className="button-quiet" onClick={() => window.print()}>Print</button>
        {scenario.changed && (
          <button type="button" className="button-quiet" onClick={scenario.reset}>Reset inputs</button>
        )}
      </div>
      <p role="status" className="mt-2 text-sm text-muted-foreground">{note}</p>
    </div>
  );
}

/** What the answer would be if more or fewer offers worked: the input nobody has measured. */
function Sweep({ oof, outcome }: { oof: ValidationOof; outcome: Outcome }) {
  const { value, offerCost } = outcome.economics;
  return (
    <Section
      title="What if fewer offers work?"
      lead="The success rate is a guess until you have run a campaign. This is the best decision at each rate, without a contact limit."
    >
      <DataTable
        caption="Decision at each success rate"
        columns={["Offers that work", "Contact from", "Customers contacted", "Expected profit", "Contacting everybody"]}
        rows={saveRateSweep(oof, value, offerCost).map((s) => [
          percent(s.save_rate, 0),
          s.contacted ? percent(s.threshold, 0) : "Nobody",
          `${count(s.contacted)} (${percent(s.contacted_share)})`,
          money(s.profit),
          money(s.contact_everybody),
        ])}
      />
    </Section>
  );
}

function Tool({ results }: { results: PipelineResults }) {
  const scenario = useScenario(results);
  const { outcome } = scenario;
  const oof = results.validation_oof;
  if (!oof) return <p className="border-t py-10">These results do not include the predictions the decision needs.</p>;
  return (
    <>
      <div className="grid gap-10 border-t py-10 lg:grid-cols-[18rem_1fr] lg:gap-14">
        <form className="space-y-7" aria-label="Your inputs" onSubmit={(e) => e.preventDefault()}>
          {SCENARIO_KEYS.map((name) => <ScenarioInput key={name} scenario={scenario} name={name} />)}
        </form>
        <div className="min-w-0 space-y-8">
          {outcome ? (
            <>
              <Answer outcome={outcome} />
              <RiskStrip oof={oof} outcome={outcome} />
              {outcome.point && <RangeNote />}
              <Actions scenario={scenario} />
            </>
          ) : (
            <p role="status" className="text-lg">Correct the marked input to see the decision.</p>
          )}
        </div>
      </div>
      {outcome && (
        <>
          <Section title="Why the line is there">
            <Figure
              title="Expected profit at every possible line"
              reading={
                outcome.point
                  ? `The vertical mark is the decision above, at ${percent(outcome.point.threshold, 0)}. Further left, offers go to customers who were staying anyway. Further right, customers who were leaving are missed.`
                  : "The curve never rises above zero, so no line earns money."
              }
              columns={["Contact from", "Contacted", "Were leaving", "Expected profit"]}
              rows={outcome.curve.map((p) => [percent(p.threshold, 0), count(p.contacted), count(p.tp), money(p.profit)])}
            >
              <ProfitChart outcome={outcome} />
            </Figure>
          </Section>
          <Sweep oof={oof} outcome={outcome} />
        </>
      )}
    </>
  );
}

export default function Decide() {
  return (
    <Page
      title="Decide who to contact"
      lead="Set what a customer is worth to you and what an offer costs. The decision is worked out on past customers of a telecom company, whose outcome is known."
    >
      <WithResults>{(results) => <Tool results={results} />}</WithResults>
    </Page>
  );
}
