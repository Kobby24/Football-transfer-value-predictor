import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError, type Player, type PlayerSummary, useApi } from "../api";
import { Explanation } from "../components/Explanation";
import { useTitle } from "../components/Layout";
import { CardRow, CardRowSkeleton } from "../components/PlayerCard";
import { PhotoCredit, Portrait } from "../components/Portrait";
import { Loading, LoadError, PlayerNotFound } from "../components/States";
import { ValueBar } from "../components/ValueBar";
import { WhatIf } from "../components/WhatIf";
import { comparison, decimal, line, money, positionName, whole, years } from "../format";

export const isMissing = (error: Error | null) =>
  error instanceof ApiError && (error.status === 404 || error.status === 422);

export const LOW_MINUTES_WARNING =
  "He has played under 450 minutes in the last year, so treat this as a rough guess.";

export function PlayerPage() {
  const { id = "" } = useParams();
  const { data: player, error, retry } = useApi<Player>(`/api/players/${encodeURIComponent(id)}`);
  useTitle(player?.name ?? (isMissing(error) ? "Player not found" : "Player"));

  if (isMissing(error)) return <PlayerNotFound />;
  if (error) return <LoadError what="this player" onRetry={retry} />;
  if (!player)
    return (
      <Loading>
        <div className="flex gap-5 py-10">
          <div className="skeleton size-28 sm:size-40" />
          <div className="flex-1 space-y-3">
            <div className="skeleton h-12 w-3/4" />
            <div className="skeleton h-5 w-1/2" />
          </div>
        </div>
        <div className="skeleton h-32 w-72 max-w-full" />
        <div className="skeleton mt-8 h-10" />
      </Loading>
    );

  const sentence = comparison(player.predicted_value, player.market_value_in_eur);
  return (
    <article>
      <header className="flex flex-wrap gap-x-5 gap-y-6 py-8 sm:grid sm:grid-cols-[10rem_1fr] sm:gap-x-8 sm:py-12">
        <div className="w-24 sm:w-auto">
          <Portrait player={player} large className="aspect-square w-full text-5xl sm:text-7xl" />
          <PhotoCredit photo={player.photo} />
        </div>
        <div className="min-w-0 flex-1 basis-40 self-center">
          <h1 className="text-4xl tracking-tight break-words sm:text-6xl">{player.name}</h1>
          <p className="mt-2 sm:text-lg">{player.current_club_name ?? "Club not listed"}</p>
          <p className="mt-1 text-sm text-muted sm:text-base">
            {line(player.league_name, positionName(player.position), `Age ${years(player.age)}`)}
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-3 sm:col-start-2">
          <Link to={`/compare?a=${player.player_id}`} className="btn btn-primary">
            Compare
          </Link>
          <CopyLink />
        </div>
      </header>

      <section aria-labelledby="value" className="border-t border-line py-10">
        <h2 id="value" className="font-sans! text-base! font-medium! text-muted">
          Predicted value
        </h2>
        <p
          data-testid="predicted-value"
          className="mt-1 font-display text-[min(6rem,27vw)] leading-[0.9] font-bold tracking-tight sm:text-[10rem]"
        >
          {money(player.predicted_value)}
        </p>
        {sentence && <p className="mt-4 text-lg sm:text-xl">{sentence}</p>}
        <div className="mt-6">
          <ValueBar values={player} />
        </div>
        {!player.enough_minutes && (
          <p role="note" className="mt-8 border-l-4 border-ink bg-panel px-4 py-3 font-medium">
            {LOW_MINUTES_WARNING}
          </p>
        )}
      </section>

      <section aria-labelledby="stats" className="border-t border-line py-10">
        <h2 id="stats" className="mb-6">
          Last 12 months
        </h2>
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,5.75rem),1fr))] gap-x-4 gap-y-6 sm:grid-cols-5">
          <Stat label="Goals" value={whole(player.goals)} />
          <Stat label="Assists" value={whole(player.assists)} />
          <Stat label="Minutes" value={whole(player.minutes)} />
          <Stat label="Goals per 90" value={decimal(player.goals_p90)} />
          <Stat label="Assists per 90" value={decimal(player.assists_p90)} />
        </dl>
      </section>

      <section aria-labelledby="why" className="border-t border-line py-10">
        <h2 id="why" className="mb-3">
          Why this value?
        </h2>
        <Explanation player={player} />
      </section>

      <WhatIf player={player} />
      <Similar player={player} />
    </article>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="mt-1 text-sm text-muted">{label}</dt>
      <dd className="font-display text-4xl leading-none font-bold sm:text-5xl">{value}</dd>
    </div>
  );
}

function CopyLink() {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2500);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(location.href);
      setState("copied");
    } catch {
      // The clipboard needs HTTPS or localhost.
      setState("failed");
    }
  }
  const text = { idle: "Copy link", copied: "Link copied", failed: "Copy it from the address bar" };
  return (
    <button type="button" className="btn" onClick={copy}>
      <span aria-live="polite">{text[state]}</span>
    </button>
  );
}

function Similar({ player }: { player: Player }) {
  const { data, error, retry } = useApi<{ players: PlayerSummary[] }>(
    `/api/players/${player.player_id}/similar`,
  );
  return (
    <section aria-labelledby="similar" className="border-t border-line py-10">
      <h2 id="similar" className="mb-2">
        Similar players
      </h2>
      <p className="mb-6 text-muted">
        {positionName(player.position)}s with the closest predicted value.
      </p>
      {error ? (
        <LoadError what="similar players" onRetry={retry} />
      ) : data ? (
        <CardRow players={data.players} />
      ) : (
        <Loading>
          <CardRowSkeleton />
        </Loading>
      )}
    </section>
  );
}
