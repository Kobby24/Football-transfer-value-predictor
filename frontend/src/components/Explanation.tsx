import type { Effect, Player } from "../api";
import { count, decimal, effect, money, positionName, whole, years } from "../format";

export const largestEffect = (effects: Effect[]) =>
  Math.max(...effects.map((e) => Math.abs(e.log_effect)), 0.01);

/** The player's own numbers behind each group. */
function detail(group: string, p: Player): string {
  switch (group) {
    case "Age":
      return `${years(p.age)} years old`;
    case "Goals":
      return `${count(p.goals, "goal")}, ${decimal(p.goals_p90)} per 90`;
    case "Assists":
      return `${count(p.assists, "assist")}, ${decimal(p.assists_p90)} per 90`;
    case "Playing time":
      return `${count(p.minutes, "minute")}, ${whole(p.minutes_per_app)} per match`;
    case "European football":
      return `${count(p.intl_cup_minutes, "minute")} in European cups`;
    case "Team results":
      return `${decimal(p.team_scored_pg, 1)} scored, ${decimal(p.team_conceded_pg, 1)} conceded a game`;
    case "Discipline":
      return `${decimal(p.yellows_p90)} yellow cards per 90`;
    case "Height":
      return p.height === null
        ? "Not recorded, so a typical height is used"
        : `${whole(p.height)} cm`;
    case "Season trend":
      return "The same for every player";
    case "League":
      return p.league_name ?? "Not recorded";
    default:
      return "";
  }
}

/** One bar growing left (lowers value) or right (raises value) from the average. */
export function EffectBar({ value, scale }: { value: number; scale: number }) {
  const width = (Math.abs(value) / scale) * 50;
  const raises = value > 0;
  return (
    <span aria-hidden="true" className="relative block h-4 w-full">
      {width > 0.2 && (
        <span
          className={`absolute inset-y-0 ${raises ? "left-1/2 rounded-r bg-up" : "right-1/2 rounded-l bg-down"}`}
          style={{ width: `${width}%` }}
        />
      )}
      <span className="absolute -inset-y-1 left-1/2 w-px -translate-x-1/2 bg-control" />
    </span>
  );
}

export function Explanation({ player }: { player: Player }) {
  const scale = largestEffect(player.explanation);
  const noun = positionName(player.position).toLowerCase();
  return (
    <div>
      <p className="max-w-2xl text-muted">
        {player.position_average !== null && (
          <>
            The model values an average {noun} at {money(player.position_average)}.{" "}
          </>
        )}
        Each bar shows how far one thing moves him up or down from there. The effects multiply
        together, so they don’t add up to a total.
      </p>
      <div
        aria-hidden="true"
        className="mt-6 grid text-xs font-medium text-muted sm:grid-cols-[15rem_1fr_4.5rem] sm:gap-4"
      >
        <span className="flex justify-between sm:col-start-2">
          <span>← Lowers value</span>
          <span>Raises value →</span>
        </span>
      </div>
      <ul className="mt-2 divide-y divide-line border-t border-line">
        {player.explanation.map((item) => (
          <li
            key={item.group}
            className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[15rem_1fr_4.5rem]"
          >
            <span>
              <span className="block font-semibold">{item.group}</span>
              <span className="block text-sm text-muted">{detail(item.group, player)}</span>
            </span>
            <span className="col-span-2 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1">
              <EffectBar value={item.log_effect} scale={scale} />
            </span>
            <span className="text-right font-semibold tabular-nums sm:col-start-3">
              {effect(item.percent)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
