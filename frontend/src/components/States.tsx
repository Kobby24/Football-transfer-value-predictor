import type { ReactNode } from "react";
import { Link } from "react-router";

export function Message(props: {
  title: string;
  children: ReactNode;
  /** True when the message is the whole page. */
  wholePage?: boolean;
}) {
  const { title, children, wholePage } = props;
  return (
    <div className="max-w-xl py-12">
      {wholePage ? <h1 className="mb-3 text-5xl">{title}</h1> : <h2 className="mb-3">{title}</h2>}
      <div className="space-y-5 text-muted">{children}</div>
    </div>
  );
}

export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert">
      <Message title={`We couldn’t load ${what}`}>
        <p>The server didn’t answer as expected. Check your connection, then try again.</p>
        <button type="button" className="btn" onClick={onRetry}>
          Try again
        </button>
      </Message>
    </div>
  );
}

export function PlayerNotFound() {
  return (
    <Message wholePage title="Player not found">
      <p>
        No player has this address. He may not have played in the last year, or the link may be
        incomplete.
      </p>
      <Link to="/" className="btn">
        Search for a player
      </Link>
    </Message>
  );
}

/** A grey stand-in, announced once to screen readers. */
export function Loading({ children }: { children: ReactNode }) {
  return (
    <div role="status">
      <span className="sr-only">Loading</span>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}
