import { useState } from "react";
import type { Photo } from "../api";
import { initials } from "../format";

// Dark enough for white initials in both themes.
const COLOURS: Record<string, string> = {
  Attack: "#9a3f2a",
  Midfield: "#7a5a10",
  Defender: "#2b5c8a",
  Goalkeeper: "#5d4a8c",
};

type Props = {
  player: { name: string; position: string; photo_url: string | null };
  /** Tailwind size and text classes. */
  className: string;
  large?: boolean;
};

/** The player's photo or, if there is none or it fails to load, his initials. */
export function Portrait({ player, className, large = false }: Props) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const base = `block shrink-0 select-none overflow-hidden rounded ${className}`;
  if (player.photo_url && failedUrl !== player.photo_url) {
    return (
      <img
        src={player.photo_url}
        alt={large ? `Photo of ${player.name}` : ""}
        loading={large ? "eager" : "lazy"}
        onError={() => setFailedUrl(player.photo_url)}
        className={`${base} bg-panel object-cover object-top`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      style={{ backgroundColor: COLOURS[player.position] ?? "#4b554e" }}
      className={`${base} grid! place-items-center font-display font-bold tracking-wide text-white`}
    >
      {initials(player.name)}
    </span>
  );
}

export function PhotoCredit({ photo }: { photo: Photo | null }) {
  if (!photo) return null;
  const text = `${photo.author ?? "Unknown author"}, ${photo.license ?? "see source"}`;
  const className = "mt-1 block min-h-11 py-1.5 text-xs leading-snug break-words text-muted";
  if (!photo.source_url) return <p className={className}>Photo: {text}</p>;
  return (
    <a
      className={`${className} underline underline-offset-2`}
      href={photo.source_url}
      rel="noreferrer"
    >
      Photo: {text}
    </a>
  );
}
