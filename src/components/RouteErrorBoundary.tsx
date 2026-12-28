import { Component, type ErrorInfo, type ReactNode } from "react";

import { PageFileError } from "../lib/pages";

interface Props {
  children: ReactNode;
  /** Changes when the visitor moves to another route; a new key clears a caught error. */
  resetKey: string;
}

interface State {
  error: Error | null;
}

/**
 * Roadmap F14. Without a boundary, one exception while rendering a page unmounts the whole
 * app and leaves a blank screen. This keeps the header and menu alive, says what
 * happened, and offers a way back. Errors are still logged for debugging.
 */
export class RouteErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("RouteErrorBoundary caught:", error, info.componentStack);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  // The visitor's inputs are in the address, so loading again keeps them.
  private retry = () => (this.state.error instanceof PageFileError ? location.reload() : this.setState({ error: null }));

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div role="alert" className="max-w-prose space-y-4 py-14">
        <h2 className="text-2xl">This page hit a problem</h2>
        <p className="text-muted-foreground">
          The rest of the site still works. Try this page again, or choose another one from the menu.
        </p>
        <button type="button" className="button" onClick={this.retry}>
          Try again
        </button>
      </div>
    );
  }
}
