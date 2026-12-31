import { useEffect, useId, useRef, useState } from "react";
import { type ControlName, type Player, type WhatIfResult, request } from "../api";
import { decimal, effect, money, positionName, signedMoney } from "../format";

const CONTROLS: { name: ControlName; label: string }[] = [
  { name: "goals", label: "Goals" },
  { name: "assists", label: "Assists" },
  { name: "minutes", label: "Minutes" },
  { name: "age", label: "Age" },
];

type Drafts = Record<ControlName, string>;

const starting = (player: Player): Drafts => ({
  goals: String(Math.round(player.goals ?? 0)),
  assists: String(Math.round(player.assists ?? 0)),
  minutes: String(Math.round(player.minutes ?? 450)),
  age: String(Math.floor(player.age ?? 26)),
});

function isValid(text: string, { min, max }: { min: number; max: number }) {
  return /^\d+$/.test(text) && Number(text) >= min && Number(text) <= max;
}

export function WhatIf({ player }: { player: Player }) {
  return (
    <section aria-labelledby="what-if" className="border-t border-line py-10">
      <h2 id="what-if" className="mb-3">
        What if?
      </h2>
      {player.what_if.enabled ? (
        <Controls key={player.player_id} player={player} />
      ) : (
        <p className="max-w-2xl text-muted">
          Not available for this player. He has played under 450 minutes, too few for changes to his
          stats to mean anything.
        </p>
      )}
    </section>
  );
}

function Controls({ player }: { player: Player }) {
  const id = useId();
  const original = starting(player);
  const { controls } = player.what_if;
  const [drafts, setDrafts] = useState(original);
  const [result, setResult] = useState<WhatIfResult | null>(null);
  const [failed, setFailed] = useState(false);

  // Send only what differs from the start, so "no change" is exactly the original value.
  const changes: Partial<Record<ControlName, number>> = {};
  let allValid = true;
  for (const { name } of CONTROLS) {
    if (!isValid(drafts[name], controls[name])) allValid = false;
    else if (drafts[name] !== original[name]) {
      const value = Number(drafts[name]);
      // Ages in the data have decimals (24.7). Moving 24 to 25 means one year older: 25.7.
      changes[name] =
        name === "age" && player.age !== null
          ? Math.min(controls.age.max, value + (player.age % 1))
          : value;
    }
  }
  const touched = CONTROLS.some(({ name }) => drafts[name] !== original[name]);
  const body = allValid ? JSON.stringify(changes) : null;

  // Keep the value moving during a drag: ask at most every 150 ms, one request at a time, and
  // always finish with the latest position. Cancelling older requests instead would leave the
  // value frozen on a slow connection.
  const [busy, setBusy] = useState(false);
  const last = useRef({ body: "{}", time: 0, resets: 0 });

  useEffect(() => {
    if (body === "{}") {
      last.current.body = body;
      last.current.resets += 1; // an answer still on its way no longer applies
      setResult(null);
      setFailed(false);
      return;
    }
    if (body === null || busy || body === last.current.body) return;
    const wait = Math.max(0, last.current.time + 150 - performance.now());
    const timer = setTimeout(() => {
      const { resets } = last.current;
      last.current = { body, time: performance.now(), resets };
      setBusy(true);
      request<WhatIfResult>(`/api/players/${player.player_id}/what-if`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      })
        .then(
          (answer) => {
            if (last.current.resets !== resets) return;
            setResult(answer);
            setFailed(false);
          },
          () => last.current.resets === resets && setFailed(true),
        )
        .finally(() => setBusy(false));
    }, wait);
    return () => clearTimeout(timer);
  }, [body, busy, player.player_id]);

  const change = result?.change_percent ?? 0;
  const per90 = {
    goals: result?.stats.goals_p90 ?? player.goals_p90,
    assists: result?.stats.assists_p90 ?? player.assists_p90,
  };
  const plural = `${positionName(player.position).toLowerCase()}s`;

  return (
    <>
      <p className="max-w-2xl text-muted">
        Change his numbers and see what the model would say. This shows patterns in the data, not a
        forecast.
      </p>
      <div className="mt-6 grid gap-6 md:mt-8 md:grid-cols-[1fr_17rem] md:gap-14">
        <div className="space-y-5">
          {CONTROLS.map(({ name, label }) => {
            const { min, max, used } = controls[name];
            const text = drafts[name];
            const valid = isValid(text, controls[name]);
            const number = valid ? Number(text) : Number(original[name]);
            const set = (value: string) => setDrafts((old) => ({ ...old, [name]: value }));
            const inputId = `${id}-${name}`;
            const hint = !used
              ? `${label} can’t change this value. The model doesn’t use them for ${plural}.`
              : !valid
                ? `Enter a whole number from ${min} to ${max}.`
                : name === "goals" || name === "assists"
                  ? `${decimal(per90[name])} per 90 minutes`
                  : name === "age" && drafts.age !== original.age
                    ? `Was ${original.age}`
                    : "";
            return (
              <div key={name}>
                <div className="flex items-center justify-between gap-4">
                  <label htmlFor={inputId} className={`font-semibold ${used ? "" : "text-muted"}`}>
                    {label}
                  </label>
                  <input
                    id={inputId}
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={text}
                    disabled={!used}
                    aria-invalid={!valid}
                    aria-describedby={`${inputId}-hint`}
                    onChange={(event) => set(event.target.value.trim())}
                    onBlur={() => (valid ? set(String(Number(text))) : set(original[name]))}
                    className="field w-20 text-right tabular-nums disabled:opacity-50 aria-invalid:border-2 aria-invalid:border-down"
                  />
                </div>
                <input
                  type="range"
                  className="slider"
                  aria-label={`${label} slider`}
                  aria-describedby={`${inputId}-hint`}
                  min={min}
                  max={max}
                  value={number}
                  disabled={!used}
                  onChange={(event) => set(event.target.value)}
                  style={
                    { "--fill": `${((number - min) / (max - min)) * 100}%` } as React.CSSProperties
                  }
                />
                <p id={`${inputId}-hint`} className="min-h-5 text-sm text-muted">
                  {hint}
                </p>
              </div>
            );
          })}
        </div>

        <div className="order-first border-line bg-bg max-md:sticky max-md:top-0 max-md:z-10 max-md:flex max-md:flex-wrap max-md:items-end max-md:justify-between max-md:gap-3 max-md:border-b max-md:py-3 md:order-none md:border-l md:pl-8">
          <div role="status">
            <p className="text-sm text-muted">{touched ? "New value" : "Current value"}</p>
            <p
              data-testid="what-if-value"
              className="font-display text-4xl leading-none md:text-6xl font-bold"
            >
              {money(result?.predicted_value ?? player.predicted_value)}
            </p>
            <p
              data-testid="what-if-change"
              className="mt-1 text-sm font-semibold md:mt-3 md:text-base"
            >
              {failed
                ? "Couldn’t update. Move a slider to try again."
                : result
                  ? `${change > 0 ? "▲" : change < 0 ? "▼" : ""} ${signedMoney(result.change_eur)} (${effect(change)})`
                  : "No change yet"}
            </p>
          </div>
          <p className="mt-1 text-sm text-muted max-md:hidden">
            Original: {money(player.predicted_value)}
          </p>
          <button
            type="button"
            className="btn md:mt-5"
            disabled={!touched}
            onClick={() => setDrafts(original)}
          >
            Reset
          </button>
        </div>
      </div>
    </>
  );
}
