import { useId } from "react";
import { Link, useSearchParams } from "react-router";
import { type Filters, type PlayerList, type PlayerSummary, useApi } from "../api";
import { useTitle } from "../components/Layout";
import { Portrait } from "../components/Portrait";
import { Loading, LoadError, Message } from "../components/States";
import { count, money, positionName, whole, years } from "../format";

type Column = {
  key: string;
  label: string;
  numeric?: boolean;
  show: (p: PlayerSummary) => string;
};

const COLUMNS: Column[] = [
  { key: "name", label: "Name", show: (p) => p.name },
  { key: "club", label: "Club", show: (p) => p.current_club_name ?? "–" },
  { key: "league", label: "League", show: (p) => p.league_name ?? "–" },
  { key: "position", label: "Position", show: (p) => positionName(p.position) },
  { key: "age", label: "Age", numeric: true, show: (p) => years(p.age) },
  { key: "goals", label: "Goals", numeric: true, show: (p) => whole(p.goals) },
  { key: "assists", label: "Assists", numeric: true, show: (p) => whole(p.assists) },
  {
    key: "predicted_value",
    label: "Predicted",
    numeric: true,
    show: (p) => money(p.predicted_value),
  },
  {
    key: "market_value",
    label: "Transfermarkt",
    numeric: true,
    show: (p) => money(p.market_value_in_eur),
  },
];

const DEFAULT_SORT = "-predicted_value";
const FILTER_KEYS = ["position", "league", "min_age", "max_age"] as const;
const AGES = Array.from({ length: 31 }, (_, i) => String(i + 15));

/** Read the address, dropping anything it can't mean so a mistyped link still works. */
function readAddress(params: URLSearchParams) {
  const age = (key: string) => (AGES.includes(params.get(key) ?? "") ? params.get(key)! : "");
  const sort = params.get("sort") ?? "";
  const page = Number(params.get("page"));
  return {
    position: params.get("position") ?? "",
    league: params.get("league") ?? "",
    min_age: age("min_age"),
    max_age: age("max_age"),
    sort: COLUMNS.some((c) => c.key === sort.replace(/^-/, "")) ? sort : DEFAULT_SORT,
    page: Number.isInteger(page) && page >= 1 && page <= 100_000 ? page : 1,
  };
}

export function Explore() {
  useTitle("Explore players");
  const [params, setParams] = useSearchParams();
  const view = readAddress(params);
  const filters = useApi<Filters>("/api/filters");

  const query = new URLSearchParams({ sort: view.sort, page: String(view.page) });
  for (const key of FILTER_KEYS) if (view[key]) query.set(key, view[key]);
  const { data, error, loading, retry } = useApi<PlayerList>(`/api/players?${query}`, true);

  function update(changes: Record<string, string>) {
    const next = new URLSearchParams(params);
    if (!("page" in changes)) next.delete("page");
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { preventScrollReset: true });
  }

  function turnTo(page: number) {
    update({ page: page > 1 ? String(page) : "" });
    window.scrollTo(0, 0);
  }

  const filtered = FILTER_KEYS.some((key) => view[key]);
  const clear = () => update(Object.fromEntries(FILTER_KEYS.map((key) => [key, ""])));
  const descending = view.sort.startsWith("-");
  const sortKey = view.sort.replace(/^-/, "");

  return (
    <>
      <h1 className="pt-10 text-5xl tracking-tight sm:text-6xl">Explore players</h1>
      <p className="mt-3 max-w-2xl text-muted">
        Everyone with at least 450 minutes in the last year. Players with fewer can still be found
        by searching on the{" "}
        <Link to="/" className="link tap">
          home page
        </Link>
        .
      </p>

      <form
        aria-label="Filter players"
        onSubmit={(event) => event.preventDefault()}
        className="mt-8 grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] items-end gap-3 sm:flex sm:flex-wrap"
      >
        <Select label="Position" value={view.position} onChange={(v) => update({ position: v })}>
          <option value="">All positions</option>
          {filters.data?.positions.map((p) => (
            <option key={p} value={p}>
              {positionName(p)}
            </option>
          ))}
        </Select>
        <Select label="League" value={view.league} onChange={(v) => update({ league: v })}>
          <option value="">All leagues</option>
          {filters.data?.leagues.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </Select>
        <Select label="Youngest" value={view.min_age} onChange={(v) => update({ min_age: v })}>
          <option value="">Any age</option>
          {AGES.map((age) => (
            <option key={age} disabled={view.max_age !== "" && +age > +view.max_age}>
              {age}
            </option>
          ))}
        </Select>
        <Select label="Oldest" value={view.max_age} onChange={(v) => update({ max_age: v })}>
          <option value="">Any age</option>
          {AGES.map((age) => (
            <option key={age} disabled={view.min_age !== "" && +age < +view.min_age}>
              {age}
            </option>
          ))}
        </Select>
        <div className="col-span-full lg:hidden">
          <Select label="Sort by" value={view.sort} onChange={(v) => update({ sort: v })}>
            {COLUMNS.flatMap((c) => {
              const up = (
                <option key={c.key} value={c.key}>
                  {c.label}, {c.numeric ? "lowest first" : "A to Z"}
                </option>
              );
              const down = (
                <option key={`-${c.key}`} value={`-${c.key}`}>
                  {c.label}, {c.numeric ? "highest first" : "Z to A"}
                </option>
              );
              return c.numeric ? [down, up] : [up, down];
            })}
          </Select>
        </div>
        <button type="button" className="btn col-span-full" onClick={clear} disabled={!filtered}>
          Clear filters
        </button>
      </form>

      {error ? (
        <LoadError what="the players" onRetry={retry} />
      ) : !data ? (
        <Loading>
          <div className="mt-8 space-y-3">
            {Array.from({ length: 10 }, (_, n) => (
              <div key={n} className="skeleton h-12" />
            ))}
          </div>
        </Loading>
      ) : data.players.length === 0 && !loading ? (
        <Message title={data.total ? "This page is empty" : "No players match"}>
          <p>
            {data.total
              ? "The list is shorter than that."
              : "Try a wider age range, or another league or position."}
          </p>
          <button type="button" className="btn" onClick={() => (data.total ? turnTo(1) : clear())}>
            {data.total ? "Go to the first page" : "Clear filters"}
          </button>
        </Message>
      ) : (
        <div aria-busy={loading} className={loading ? "opacity-60 transition-opacity" : ""}>
          <p role="status" className="mt-8 mb-3 text-sm text-muted">
            {count(data.total, "player")}
          </p>

          <table className="w-full text-sm max-lg:hidden">
            <thead>
              <tr className="border-b-2 border-ink">
                {COLUMNS.map((column) => {
                  const current = column.key === sortKey;
                  const next = current
                    ? descending
                      ? column.key
                      : `-${column.key}`
                    : column.numeric
                      ? `-${column.key}`
                      : column.key;
                  return (
                    <th
                      key={column.key}
                      aria-sort={current ? (descending ? "descending" : "ascending") : undefined}
                      className={column.numeric ? "text-right" : "text-left"}
                    >
                      <button
                        type="button"
                        onClick={() => update({ sort: next })}
                        className={`min-h-11 px-1.5 font-semibold whitespace-nowrap hover:underline ${current ? "" : "text-muted"}`}
                      >
                        {column.label}
                        <span aria-hidden="true">{current ? (descending ? " ↓" : " ↑") : ""}</span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {data.players.map((player) => (
                <tr key={player.player_id} className="border-b border-line hover:bg-panel">
                  {COLUMNS.map((column) =>
                    column.key === "name" ? (
                      <td key="name" className="py-2 pr-3 pl-1.5">
                        <Link
                          to={`/player/${player.player_id}`}
                          className="flex items-center gap-3 font-semibold hover:underline"
                        >
                          <Portrait player={player} className="size-10 text-base" />
                          {player.name}
                        </Link>
                      </td>
                    ) : (
                      <td
                        key={column.key}
                        className={`px-1.5 py-2 ${column.numeric ? "text-right tabular-nums" : ""} ${column.key === "predicted_value" ? "font-semibold" : ""}`}
                      >
                        {column.show(player)}
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>

          <ul className="divide-y divide-line border-y border-line sm:grid sm:grid-cols-2 sm:gap-x-8 lg:hidden">
            {data.players.map((player) => (
              <li key={player.player_id}>
                <Link to={`/player/${player.player_id}`} className="flex flex-wrap gap-3 py-4">
                  <Portrait player={player} className="size-14 text-xl" />
                  <span className="min-w-0 flex-1 basis-40">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="font-display text-xl leading-tight font-bold">
                        {player.name}
                      </span>
                      <span className="shrink-0 font-display text-xl font-bold">
                        {money(player.predicted_value)}
                      </span>
                    </span>
                    <span className="block text-sm text-muted">
                      {[player.current_club_name, player.league_name].filter(Boolean).join(" · ")}
                    </span>
                    <span className="block text-sm text-muted">
                      {positionName(player.position)}, {years(player.age)} ·{" "}
                      {count(player.goals, "goal")} · {count(player.assists, "assist")}
                    </span>
                    <span className="block text-sm text-muted">
                      Transfermarkt:{" "}
                      {player.market_value_in_eur === null
                        ? "no value"
                        : money(player.market_value_in_eur)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          <nav
            aria-label="Pages"
            className="mt-6 flex flex-wrap items-center justify-between gap-3"
          >
            <button
              type="button"
              className="btn"
              disabled={view.page <= 1}
              onClick={() => turnTo(view.page - 1)}
            >
              Previous
            </button>
            <span className="text-sm text-muted">
              Page {view.page} of {data.pages}
            </span>
            <button
              type="button"
              className="btn"
              disabled={view.page >= data.pages}
              onClick={() => turnTo(view.page + 1)}
            >
              Next
            </button>
          </nav>
        </div>
      )}
    </>
  );
}

function Select(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="min-w-0 text-sm font-medium">
      <label htmlFor={id} className="mb-1.5 block">
        {props.label}
      </label>
      <select
        id={id}
        className="field w-full"
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      >
        {props.children}
      </select>
    </div>
  );
}
