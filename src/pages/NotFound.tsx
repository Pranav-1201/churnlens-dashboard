import { Link } from "react-router-dom";

import { Page } from "@/components/Page";

export default function NotFound() {
  return (
    <Page title="Page not found" lead="There is nothing at this address.">
      <Link className="button" to="/">Go to the start page</Link>
    </Page>
  );
}
