import { Link } from "react-router-dom";

import { Page, Section } from "@/components/Page";
import { EMAIL, LINKEDIN_URL, REPO_URL } from "@/lib/links";

export default function About() {
  return (
    <Page
      title="About ChurnLens"
      lead="A project by Pranav Upadhyay about the step after the prediction: what to do with it."
    >
      <Section title="Why it exists">
        <div className="max-w-prose space-y-4">
          <p>
            Many churn projects stop at a model and its accuracy. A company still has to decide whom to contact, and that
            depends on money the model knows nothing about.
          </p>
          <p>
            ChurnLens started as a notebook that compared models. An earlier version assumed that every offer works, and
            advised contacting about three customers in four. Adding the success rate changed the advice more than any
            change of model did.
          </p>
        </div>
      </Section>
      <Section title="How it works">
        <div className="max-w-prose space-y-4">
          <p>
            A Python pipeline trains and checks the models and records its results. This site works out every decision in
            your browser from those recorded predictions, and automated tests compare the browser's figures with Python's.
          </p>
          <p>Only <Link className="link" to="/customer">scoring a new customer</Link> uses a server.</p>
        </div>
      </Section>
      <Section title="Code">
        <p>
          <a className="link" href={REPO_URL}>ChurnLens on GitHub</a>. Found a mistake?{" "}
          <a className="link" href={`${REPO_URL}/issues`}>Open an issue</a>.
        </p>
      </Section>
      <Section title="Contact">
        <p>
          Write to Pranav Upadhyay at <a className="link break-words" href={`mailto:${EMAIL}`}>{EMAIL}</a>, or on{" "}
          <a className="link" href={LINKEDIN_URL}>LinkedIn</a>.
        </p>
      </Section>
    </Page>
  );
}
