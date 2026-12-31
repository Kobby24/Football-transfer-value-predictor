import { Link, useNavigate } from "react-router";
import { type PlayerList, useApi } from "../api";
import { useTitle } from "../components/Layout";
import { CardRow, CardRowSkeleton } from "../components/PlayerCard";
import { PlayerSearch } from "../components/PlayerSearch";
import { Loading, LoadError } from "../components/States";

export function Home() {
  useTitle(null);
  const navigate = useNavigate();
  const { data, error, retry } = useApi<PlayerList>("/api/players?sort=-predicted_value");

  return (
    <>
      <section className="max-w-3xl pt-12 pb-14 sm:pt-20 sm:pb-20">
        <h1 className="text-5xl tracking-tight sm:text-7xl">What is a footballer worth?</h1>
        <p className="mt-4 mb-8 text-lg text-muted">
          Search for a player to see what our model makes of his last year, and why.
        </p>
        <PlayerSearch
          large
          autoFocus
          label="Search for a player"
          placeholder="Player name"
          onSelect={(player) => navigate(`/player/${player.player_id}`)}
        />
      </section>
      <section aria-labelledby="top" className="border-t border-line pt-8">
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
          <h2 id="top">Highest predicted values</h2>
          <Link to="/explore" className="link tap shrink-0 px-1 text-sm font-medium">
            See all
          </Link>
        </div>
        {error ? (
          <LoadError what="the players" onRetry={retry} />
        ) : data ? (
          <CardRow players={data.players.slice(0, 5)} />
        ) : (
          <Loading>
            <CardRowSkeleton />
          </Loading>
        )}
      </section>
    </>
  );
}
