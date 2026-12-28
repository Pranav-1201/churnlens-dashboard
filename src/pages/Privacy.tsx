import { Page, Section } from "@/components/Page";
import { REPO_URL } from "@/lib/links";

export default function Privacy() {
  return (
    <Page title="Privacy" lead="No account, no cookies. Only the customer form sends what you enter.">
      <Section title="What you enter">
        <ul className="max-w-prose list-disc space-y-3 pl-5">
          <li>
            On the pages about the sample customers, the customer value, offer cost, success rate and contact limit are worked out in your browser. They are kept
            in the page's address, so whoever gets your link sees them, and the web server receives them when the link
            is opened.
          </li>
          <li>
            "Score this customer" sends the form to the scoring service. It answers with a probability and does not store
            the values. The form asks for no name or contact details.
          </li>
        </ul>
      </Section>
      <Section title="Your own file">
        <ul className="max-w-prose list-disc space-y-3 pl-5">
          <li>
            On "Your data", your browser reads the file and trains the model itself. The part of the page that reads the
            file is not allowed to connect to any other site, and it sends nothing to this one.
          </li>
          <li>
            The file, your amounts and the result are not stored and not put in the page's address. Closing or reloading
            the page removes them.
          </li>
          <li>
            The contact list is made the same way from your second file. It leaves the page only when you download it, and
            it holds every column of that file. Keep it as safe as the file itself.
          </li>
          <li>The tools for the training come from this site. Your browser may keep them, so the next visit starts faster.</li>
        </ul>
      </Section>
      <Section title="What is stored">
        <ul className="max-w-prose list-disc space-y-3 pl-5">
          <li>In your browser: your choice of light or dark theme, once you make one.</li>
          <li>
            In the scoring service's log: the time, the address you asked for and the result code. It also counts
            requests per IP address in memory, to limit how many one visitor can send.
          </li>
          <li>
            Cloudflare hosts the site and Render hosts the scoring service. Both receive your IP address and may keep
            their own logs. If the site cannot be reached, your browser may report the failed connection to Cloudflare.
          </li>
        </ul>
      </Section>
      <Section title="The customers shown">
        <p className="max-w-prose">
          They come from IBM's public sample data. It holds customer numbers but no names, and this site does not show
          the numbers.
        </p>
      </Section>
      <Section title="Questions">
        <p><a className="link" href={`${REPO_URL}/issues`}>Open an issue</a>. Issues are public.</p>
      </Section>
    </Page>
  );
}
