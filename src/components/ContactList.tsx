import { Field, FILE_INPUT } from "@/components/Field";
import { Section } from "@/components/Page";
import { count, percent } from "@/lib/format";
import { maxMegabytes, type Scored, type Unknown } from "@/lib/ownData";

/** The file of current customers and how far it got. `busy` says what is being done now. */
export type Current = { name: string; busy?: string; problem?: string; scored?: Scored };

const customers = (n: number) => `${count(n)} ${n === 1 ? "customer" : "customers"}`;

function what({ new: fresh, empty, outside, examples }: Unknown): string {
  return [
    fresh > 0 && `${customers(fresh)} with a value the model has not learned, such as ${examples.map((e) => `“${e.length > 30 ? `${e.slice(0, 30)}…` : e}”`).join(", ")}`,
    empty > 0 && `${customers(empty)} with an empty cell, which the model has not seen in this column`,
    outside > 0 && `${customers(outside)} with a number lower or higher than any the model has seen`,
  ].filter(Boolean).join("; ");
}

export function ContactList({ line, columns, current, onChoose, onStop, onDownload }: {
  /** Contact from this churn probability; null when the decision is to contact nobody. */
  line: number | null;
  columns: string[];
  current: Current | null;
  onChoose: (file: File | undefined) => void;
  onStop: () => void;
  onDownload: (line: number) => void;
}) {
  const { busy, problem, scored } = current ?? {};
  // The same rule as in own_data.contact_list, on the same probabilities.
  const chosen = scored && line !== null ? scored.probs.filter((p) => p >= line).length : 0;
  return (
    <div className="print:hidden [overflow-wrap:anywhere]">
      <Section
        title="Who to contact now"
        lead="Choose a file of your current customers. The model gives each one a churn probability, and you download the list of those worth an offer."
      >
        {line === null ? (
          <p className="max-w-prose">With these amounts, offers do not earn anything, so there is no list to make.</p>
        ) : (
          <>
            <Field
              label="A CSV file of current customers"
              hint={`Up to ${maxMegabytes()} MB. It needs the columns the model uses, with the same names and units: ${columns.join(", ")}. Other columns, such as a name or an email address, may stay: they come back in the list.`}
            >
              {/* Emptied before each choice, so that a corrected file of the same name can be chosen again. */}
              {(ids) => <input {...ids} {...FILE_INPUT} onClick={(e) => { e.currentTarget.value = ""; }} onChange={(e) => onChoose(e.target.files?.[0])} />}
            </Field>
            <div role="status" className="mt-6">
              {busy && <p className="border-l-4 border-primary pl-4">{busy}.</p>}
              {scored && (
                <>
                  <p className="font-serif text-2xl font-semibold">
                    {chosen > 0 ? `Contact ${count(chosen)} of ${count(scored.probs.length)} current customers.` : "Contact none of your current customers."}
                  </p>
                  <p className="mt-3 max-w-prose">
                    {current!.name}: everyone with a churn probability of {percent(line, 0)} or more.
                    {scored.left_already > 0 && ` ${customers(scored.left_already)} in the file already left and ${scored.left_already === 1 ? "is" : "are"} not counted.`}
                    {" "}The profit above is for your past customers, not for this list.
                  </p>
                </>
              )}
            </div>
            {busy && !scored && <button type="button" className="button-quiet mt-3" onClick={onStop}>Stop</button>}
            {scored && scored.unknown.length > 0 && (
              <div className="mt-6 max-w-prose border-l-4 border-risk pl-4">
                <p className="font-medium">Some cells are new to the model, so these customers' probabilities are less certain:</p>
                <ul className="mt-2 list-disc space-y-2 pl-5">
                  {scored.unknown.map((u) => <li key={u.name}><strong className="font-medium">{u.name}</strong>: {what(u)}.</li>)}
                </ul>
                <p className="mt-3">If there are many, check that both files write this column in the same way.</p>
              </div>
            )}
            {chosen > 0 && (
              <>
                <button type="button" className="button mt-6 w-full sm:w-auto" disabled={Boolean(busy)} onClick={() => onDownload(line)}>Download the list</button>
                <p className="mt-3 max-w-prose text-sm text-muted-foreground">
                  A CSV file with all columns of your file, the most likely to leave first. A cell that a spreadsheet would
                  run as a formula gets an apostrophe in front.
                </p>
              </>
            )}
            {problem && <p role="alert" className="mt-6 max-w-prose border-l-4 border-risk pl-4">{problem}</p>}
          </>
        )}
      </Section>
    </div>
  );
}
