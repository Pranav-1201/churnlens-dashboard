import { Link, useLocation } from "react-router-dom";

import { Answer } from "@/components/Answer";
import { Page, Section } from "@/components/Page";
import { RiskStrip } from "@/components/RiskStrip";
import { ScenarioInput } from "@/components/ScenarioInputs";
import { WithResults } from "@/components/WithResults";
import { scenarioSearch, useScenario } from "@/hooks/useScenario";
import { count, money, percent } from "@/lib/format";
import { heldOutResult } from "@/lib/heldOut";
import type { PipelineResults } from "@/services/api";

function Tool({ results }: { results: PipelineResults }) {
  const scenario = useScenario(results);
  const search = scenarioSearch(useLocation().search);
  const { outcome } = scenario;
  return (
    <div className="grid gap-10 border-t py-10 lg:grid-cols-[1fr_18rem] lg:gap-14">
      <div className="min-w-0 space-y-8">
        {outcome ? (
          <>
            <Answer outcome={outcome} />
            <RiskStrip oof={results.validation_oof!} outcome={outcome} />
          </>
        ) : (
          <p className="text-muted-foreground">Correct the input to see the decision.</p>
        )}
      </div>
      <div className="space-y-6">
        <ScenarioInput scenario={scenario} name="success" />
        <Link className="button w-full" to={{ pathname: "/decide", search }}>Use your own numbers</Link>
      </div>
    </div>
  );
}

function Reasons({ results }: { results: PipelineResults }) {
  const test = heldOutResult(results);
  const gap = results.calibration?.after.max_gap;
  return (
    <Section title="Why believe it?">
      <dl className="grid gap-8 md:grid-cols-3">
        {gap !== undefined && (
          <div>
            <dt className="font-medium">The probabilities match what happened</dt>
            <dd className="mt-2 text-muted-foreground">
              Across ten groups of customers, predicted and actual churn differ by at most {percent(gap)}.
            </dd>
          </div>
        )}
        {test && (
          <div>
            <dt className="font-medium">It was checked on customers set aside</dt>
            <dd className="mt-2 text-muted-foreground">
              On {count(test.rows)} customers not used to build it, the rule earns {money(test.profit)}, against{" "}
              {money(test.profitContactingEverybody)} for contacting everybody.
            </dd>
          </div>
        )}
        <div>
          <dt className="font-medium">What it cannot tell you</dt>
          <dd className="mt-2 text-muted-foreground">
            How many offers work. The data has no record of past offers, so that number is yours to supply.
          </dd>
        </div>
      </dl>
      <p className="mt-8"><Link className="link" to="/evidence">See the evidence</Link></p>
    </Section>
  );
}

export default function Home() {
  return (
    <Page
      title="Which customers are worth a retention offer?"
      lead="A retention offer costs money every time, and pays off only when the customer was leaving and the offer changes their mind. ChurnLens works out where to draw the line."
    >
      <WithResults>
        {(results) => (
          <>
            <Tool results={results} />
            <Reasons results={results} />
          </>
        )}
      </WithResults>
    </Page>
  );
}
