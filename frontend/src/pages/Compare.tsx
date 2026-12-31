import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { type Player, useApi } from "../api";
import { EffectBar, largestEffect } from "../components/Explanation";
import { useTitle } from "../components/Layout";
import { PlayerSearch } from "../components/PlayerSearch";
import { PhotoCredit, Portrait } from "../components/Portrait";
import { Loading, LoadError } from "../components/States";
import { ValueBar, valueDomain } from "../components/ValueBar";
import { comparison, decimal, effect, line, money, positionName, whole, years } from "../format";
import { isMissing, LOW_MINUTES_WARNING } from "./PlayerPage";

type Side = "a" | "b";
type Loaded = ReturnType<typeof useApi<Player>>;

export function Compare() {
  const [params, setParams] = useSearchParams();
  const ids = { a: params.get("a"), b: params.get("b") };
  const url = (id: string | null) => (id ? `/api/players/${encodeURIComponent(id)}` : null);
  const loaded: Record<Side, Loaded> = {
    a: useApi<Player>(url(ids.a)),
    b: useApi<Player>(url(ids.b)),
  };
  const a = loaded.a.data;
  const b = loaded.b.data;
  useTitle(a && b ? `${a.name} and ${b.name}` : "Compare players");

  function go(next: Record<Side, string | null>) {
    const query = new URLSearchParams();
    if (next.a) query.set("a", next.a);
    if (next.b) query.set("b", next.b);
    setParams(query);
  }

  const players = [a, b].filter((p) => p !== null);
  const domain = players.length ? valueDomain(players) : undefined;
  const pair = (render: (player: Player) => ReactNode) => (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-x-4 gap-y-8 sm:gap-x-10">
      <div className="min-w-0">{a && render(a)}</div>
      <div className="min-w-0">{b && render(b)}</div>
    </div>
  );

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4 pt-10 pb-8">
        <h1 className="text-5xl tracking-tight sm:text-6xl">Compare players</h1>
        <button
          type="button"
          className="btn"
          disabled={!ids.a && !ids.b}
          onClick={() => go({ a: ids.b, b: ids.a })}
        >
          Swap
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 sm:gap-10">
        {(["a", "b"] as const).map((side) => (
          <PlayerSearch
            key={side}
            label={`${ids[side] ? "Change" : "Choose"} ${side === "a" ? "first" : "second"} player`}
            placeholder="Player name"
            onSelect={(player) => go({ ...ids, [side]: String(player.player_id) })}
          />
        ))}
      </div>

      <div className="mt-8 grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-4 border-t border-line pt-8 sm:gap-10">
        <Heading {...loaded.a} chosen={ids.a !== null} />
        <Heading {...loaded.b} chosen={ids.b !== null} />
      </div>

      {players.length > 0 && (
        <>
          <Section title="Predicted value">
            {pair((p) => (
              <>
                <p className="mb-1 text-sm text-muted">{p.name}</p>
                <p className="mb-3 font-display text-5xl leading-none font-bold sm:text-7xl">
                  {money(p.predicted_value)}
                </p>
                <ValueBar values={p} domain={domain} compact />
                <p className="mt-4 text-sm sm:text-base">
                  {comparison(p.predicted_value, p.market_value_in_eur) ??
                    "No Transfermarkt value to compare with."}
                </p>
                {!p.enough_minutes && (
                  <p
                    role="note"
                    className="mt-4 border-l-4 border-ink bg-panel p-3 text-sm font-medium"
                  >
                    {LOW_MINUTES_WARNING}
                  </p>
                )}
              </>
            ))}
          </Section>
          <Section title="Last 12 months">
            <StatTable a={a} b={b} />
          </Section>
          <Section title="Why these values?">
            <p className="mb-6 max-w-2xl text-muted">
              Compared with an average player in each one’s own position. Bars to the right raise
              the value and bars to the left lower it.
            </p>
            <Effects a={a} b={b} />
          </Section>
        </>
      )}
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10 border-t border-line pt-8">
      <h2 className="mb-6">{title}</h2>
      {children}
    </section>
  );
}

function Heading({ data: player, error, retry, chosen }: Loaded & { chosen: boolean }) {
  if (!chosen) return <p className="text-muted">Search above to add a player here.</p>;
  if (isMissing(error))
    return <p className="text-muted">This player wasn’t found. Search above to choose another.</p>;
  if (error) return <LoadError what="this player" onRetry={retry} />;
  if (!player)
    return (
      <Loading>
        <div className="skeleton size-28 sm:size-40" />
        <div className="skeleton mt-4 h-9 w-3/4" />
      </Loading>
    );
  return (
    <div className="min-w-0">
      <div className="w-28 sm:w-40">
        <Portrait player={player} large className="aspect-square w-full text-5xl sm:text-7xl" />
        <PhotoCredit photo={player.photo} />
      </div>
      <h2 className="mt-4 text-3xl! break-words sm:text-4xl!">
        <Link to={`/player/${player.player_id}`} className="tap hover:underline">
          {player.name}
        </Link>
      </h2>
      <p className="mt-2 text-sm sm:text-base">{player.current_club_name ?? "Club not listed"}</p>
      <p className="text-sm text-muted sm:text-base">
        {line(player.league_name, positionName(player.position), `Age ${years(player.age)}`)}
      </p>
    </div>
  );
}

type Pair = { a: Player | null; b: Player | null };

const STATS: [string, (p: Player) => string][] = [
  ["Goals", (p) => whole(p.goals)],
  ["Assists", (p) => whole(p.assists)],
  ["Minutes", (p) => whole(p.minutes)],
  ["Goals per 90", (p) => decimal(p.goals_p90)],
  ["Assists per 90", (p) => decimal(p.assists_p90)],
];

function StatTable({ a, b }: Pair) {
  const sides = [a, b].filter((p) => p !== null);
  return (
    <table className="w-full max-w-2xl table-fixed">
      <thead>
        <tr className="border-b border-line text-sm">
          <th className="py-2 text-left font-medium text-muted">Stat</th>
          {sides.map((p, i) => (
            <th key={i} className="py-2 pl-3 text-right align-bottom font-semibold break-words">
              {p.name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {STATS.map(([label, show]) => (
          <tr key={label} className="border-b border-line">
            <th className="py-2 text-left font-normal text-muted">{label}</th>
            {sides.map((p, i) => (
              <td key={i} className="py-2 text-right text-lg font-semibold tabular-nums">
                {show(p)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Effects({ a, b }: Pair) {
  const sides = [a, b].filter((p) => p !== null);
  const scale = largestEffect(sides.flatMap((p) => p.explanation));
  // Every group either player uses, ordered by its biggest effect.
  const sizes = new Map<string, number>();
  for (const item of sides.flatMap((p) => p.explanation))
    sizes.set(item.group, Math.max(sizes.get(item.group) ?? 0, Math.abs(item.log_effect)));
  const groups = [...sizes].sort((x, y) => y[1] - x[1]).map(([group]) => group);

  return (
    <ul className="divide-y divide-line border-b border-line">
      <li
        aria-hidden="true"
        className="grid grid-cols-2 gap-4 pb-2 text-sm font-semibold sm:gap-10"
      >
        <span>{a?.name}</span>
        <span>{b?.name}</span>
      </li>
      {groups.map((group) => (
        <li key={group} className="py-3">
          <h3 className="mb-2 font-sans! text-base! font-semibold!">{group}</h3>
          <div className="grid grid-cols-2 gap-4 sm:gap-10">
            {[a, b].map((player, index) => {
              if (!player) return <span key={index} />;
              const item = player.explanation.find((e) => e.group === group);
              return (
                <div
                  key={index}
                  className="flex flex-col-reverse items-start gap-1.5 sm:flex-row sm:items-center sm:gap-3"
                >
                  <span className="sr-only">{player.name}:</span>
                  {item ? (
                    <>
                      <span className="w-full sm:order-1">
                        <EffectBar value={item.log_effect} scale={scale} />
                      </span>
                      <span className="sm:order-2 sm:w-14 shrink-0 text-sm font-semibold tabular-nums sm:text-right">
                        {effect(item.percent)}
                      </span>
                    </>
                  ) : (
                    <span className="text-sm text-muted">
                      Not used for {positionName(player.position).toLowerCase()}s
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </li>
      ))}
    </ul>
  );
}
