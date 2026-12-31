import { useEffect, useId, useRef, useState } from "react";
import { type PlayerSummary, request } from "../api";
import { positionName, years } from "../format";
import { Portrait } from "./Portrait";

type Props = {
  label: string;
  onSelect: (player: PlayerSummary) => void;
  large?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
};

type Results = { query: string; players: PlayerSummary[]; failed: boolean };

export function PlayerSearch({ label, onSelect, large, autoFocus, placeholder }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [results, setResults] = useState<Results | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const query = text.trim();

  useEffect(() => {
    if (autoFocus) input.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  useEffect(() => {
    if (query.length < 2) {
      setResults(null);
      return;
    }
    // Aborting on every keystroke means a slow, older answer can never replace a newer one.
    const controller = new AbortController();
    const show = (players: PlayerSummary[], failed: boolean) => {
      if (controller.signal.aborted) return;
      setResults({ query, players, failed });
      setActive(0);
    };
    const timer = setTimeout(() => {
      request<{ players: PlayerSummary[] }>(
        `/api/players/search?q=${encodeURIComponent(query)}&limit=8`,
        { signal: controller.signal },
      ).then(
        (body) => show(body.players, false),
        () => show([], true),
      );
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const players = results?.players ?? [];
  const showing = open && query.length >= 2 && results !== null;
  const hasOptions = showing && players.length > 0;

  function choose(player: PlayerSummary) {
    setText("");
    setResults(null);
    setOpen(false);
    onSelect(player);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") {
      if (showing) event.preventDefault();
      setOpen(false);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!hasOptions) return setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((active + step + players.length) % players.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const player = players[active];
      // Only act on results that belong to what is typed now.
      if (hasOptions && player && results.query === query) choose(player);
    }
  }

  const status = !showing
    ? ""
    : results.failed
      ? "Search isn’t working right now. Try again in a moment."
      : players.length === 0
        ? `No player found for “${results.query}”. Only players active in the last year are listed.`
        : "";

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <label
        htmlFor={`${id}-input`}
        className={large ? "sr-only" : "mb-1.5 block text-sm font-medium"}
      >
        {label}
      </label>
      <div className="relative">
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 fill-none stroke-muted stroke-2 ${large ? "left-4 size-6" : "left-3 size-4"}`}
        >
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="m13 13 5 5" strokeLinecap="round" />
        </svg>
        <input
          ref={input}
          id={`${id}-input`}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={hasOptions}
          aria-controls={`${id}-list`}
          aria-activedescendant={hasOptions ? `${id}-${active}` : undefined}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={100}
          placeholder={placeholder}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className={`w-full rounded border bg-bg text-ink placeholder:text-muted ${
            large
              ? "h-16 border-2 border-ink pr-4 pl-13 text-lg sm:text-xl"
              : "h-11 border-control pr-3 pl-9 text-base sm:text-sm"
          }`}
        />
      </div>

      <div
        className={`absolute inset-x-0 top-full z-20 mt-1 rounded border border-control bg-bg ${showing ? "" : "hidden"}`}
      >
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label="Matching players"
          className="max-h-[60vh] overflow-y-auto"
        >
          {hasOptions &&
            players.map((player, index) => (
              <li
                key={player.player_id}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === active}
                ref={(node) => {
                  if (index === active) node?.scrollIntoView({ block: "nearest" });
                }}
                // Keep focus in the box, so a press doesn't close the list before the click.
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => index !== active && setActive(index)}
                onClick={() => choose(player)}
                className={`flex items-center gap-3 border-l-4 px-3 py-2 ${index === active ? "border-accent bg-panel" : "border-transparent"}`}
              >
                <Portrait player={player} className="size-10 text-base" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{player.name}</span>
                  <span className="block truncate text-sm text-muted">
                    {player.current_club_name ?? "Club not listed"}
                  </span>
                </span>
                <span className="shrink-0 text-right text-sm text-muted">
                  <span className="block">{positionName(player.position)}</span>
                  <span className="block">Age {years(player.age)}</span>
                </span>
              </li>
            ))}
        </ul>
        <p role="status" className={status ? "px-4 py-4 text-sm text-muted" : "sr-only"}>
          {status || (hasOptions ? `${players.length} players found` : "")}
        </p>
      </div>
    </div>
  );
}
