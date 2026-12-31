import { Link } from "react-router";
import type { PlayerSummary } from "../api";
import { money, positionName, years } from "../format";
import { Portrait } from "./Portrait";

export function PlayerCard({ player }: { player: PlayerSummary }) {
  return (
    <Link
      to={`/player/${player.player_id}`}
      className="group flex h-full flex-wrap items-center gap-x-4 gap-y-2 border-ink hover:border-accent max-sm:py-3 sm:block sm:border-t-2 sm:pt-3"
    >
      <Portrait
        player={player}
        className="aspect-square w-16 text-2xl sm:mb-3 sm:w-full sm:text-5xl"
      />
      <span className="min-w-0 flex-1 basis-24">
        <span className="block font-display text-xl leading-tight font-bold break-words group-hover:underline">
          {player.name}
        </span>
        <span className="mt-1 block text-sm text-muted">
          {player.current_club_name ?? "Club not listed"}
        </span>
        <span className="block text-sm text-muted">
          {positionName(player.position)}, {years(player.age)}
        </span>
      </span>
      <span className="block font-display text-2xl sm:mt-2 sm:text-3xl leading-none font-bold">
        {money(player.predicted_value)}
      </span>
    </Link>
  );
}

const GRID =
  "grid grid-cols-1 gap-x-4 max-sm:divide-y max-sm:divide-line max-sm:border-y max-sm:border-line sm:grid-cols-3 sm:gap-y-8 lg:grid-cols-5";

export function CardRow({ players }: { players: PlayerSummary[] }) {
  return (
    <ul className={GRID}>
      {players.map((player) => (
        <li key={player.player_id}>
          <PlayerCard player={player} />
        </li>
      ))}
    </ul>
  );
}

export function CardRowSkeleton() {
  return (
    <div className={GRID}>
      {[0, 1, 2, 3, 4].map((n) => (
        <div key={n} className="max-sm:py-3">
          <div className="skeleton aspect-square max-sm:w-16" />
          <div className="skeleton mt-3 h-5 w-3/4" />
          <div className="skeleton mt-2 h-8 w-1/2" />
        </div>
      ))}
    </div>
  );
}
