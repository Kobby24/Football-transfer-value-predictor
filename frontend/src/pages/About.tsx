import type { ReactNode } from "react";
import { type Health, type PhotoCredit, useApi } from "../api";
import { useTitle } from "../components/Layout";
import { longDate, whole } from "../format";

const CREDIT_LINK = "link inline-flex min-h-11 min-w-11 items-center";

export function About() {
  useTitle("About");
  const { data: health } = useApi<Health>("/api/health");
  const { data: credits } = useApi<{ photos: PhotoCredit[] }>("/api/photo-credits");

  return (
    <div className="max-w-2xl">
      <h1 className="pt-10 pb-8 text-5xl tracking-tight sm:text-6xl">About these values</h1>

      <Part title="What is predicted">
        <p>
          Transfermarkt publishes an estimate of what each footballer is worth. Our model predicts
          that estimate from a player’s recent record. It is not a transfer fee, and it doesn’t say
          what any club would really pay.
        </p>
      </Part>
      <Part title="What the model looks at">
        <p>
          His age, league and minutes played, his team’s results and how much European football he
          gets. Outfield players are also judged on goals and assists. There is a separate model for
          goalkeepers, defenders, midfielders and attackers, so the same stat can count for more in
          one position than in another.
        </p>
      </Part>
      <Part title="What it leaves out">
        <p>
          Contract length and injuries aren’t included, and both matter a lot in real transfers. Nor
          are reputation, international form or the quality of a performance beyond goals and
          assists.
        </p>
      </Part>
      <Part title="Where to be careful">
        <p>
          Stars are the hardest to value. Well-regarded players tend to come out lower than
          Transfermarkt has them. For the very biggest names it often goes the other way: a great
          season at a top club multiplies up to more than anyone would pay.
        </p>
        <p>
          Anyone with under 450 minutes in the last year carries a warning. One goal in a few
          minutes can send the prediction far too high.
        </p>
        <p>
          The likely range is there for a reason. Take it more seriously than the single number.
        </p>
      </Part>
      <Part title="The data">
        <p>
          {health
            ? `${whole(health.player_count)} players who appeared in the 12 months up to ${longDate(health.as_of)}. `
            : "Players who appeared in the last 12 months. "}
          Clubs and values are as they were when the data was collected.
        </p>
      </Part>
      <Part title="Photo credits">
        {credits?.photos.length ? (
          <>
            <p>Photos come from Wikimedia Commons, under the licences listed here.</p>
            <details>
              <summary className="cursor-pointer py-3 font-medium text-ink">
                Show all {credits.photos.length} credits
              </summary>
              <ul className="mt-2 divide-y divide-line text-sm">
                {credits.photos.map((photo) => (
                  <li key={photo.player_id} className="pt-3 break-words">
                    {photo.name}: {photo.author ?? "Unknown author"}
                    <span className="flex flex-wrap gap-x-4">
                      {photo.license_url ? (
                        <a className={CREDIT_LINK} href={photo.license_url}>
                          {photo.license}
                        </a>
                      ) : (
                        <span className="inline-flex min-h-11 items-center">{photo.license}</span>
                      )}
                      {photo.source_url && (
                        <a className={CREDIT_LINK} href={photo.source_url}>
                          Source
                        </a>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </>
        ) : (
          <p>
            No photos are in use at the moment, so players are shown by their initials. Any photos
            added later will come from Wikimedia Commons and be credited here.
          </p>
        )}
      </Part>
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line py-7">
      <h2 className="mb-3">{title}</h2>
      <div className="space-y-3 leading-relaxed text-muted">{children}</div>
    </section>
  );
}
