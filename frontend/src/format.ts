const trim = (n: number, digits: number) => n.toFixed(digits).replace(/\.0+$/, "");

/** €850k, €4.2m, €120m, €1.3bn */
export function money(value: number | null): string {
  if (value === null) return "–";
  const size = Math.abs(value);
  const sign = value < 0 ? "−" : "";
  if (size >= 999.5e6) return `${sign}€${trim(size / 1e9, 1)}bn`;
  if (size >= 99.95e6) return `${sign}€${trim(size / 1e6, 0)}m`;
  if (size >= 999.5e3) return `${sign}€${trim(size / 1e6, 1)}m`;
  if (size >= 999.5) return `${sign}€${trim(size / 1e3, 0)}k`;
  return `${sign}€${trim(size, 0)}`;
}

export const signedMoney = (value: number) =>
  Math.abs(value) < 0.5 ? "€0" : value > 0 ? `+${money(value)}` : money(value);

const grouped = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
export const whole = (value: number | null) => (value === null ? "–" : grouped.format(value));
/** 1 goal, 27 goals */
export const count = (value: number | null, noun: string) =>
  `${whole(value)} ${noun}${value === 1 ? "" : "s"}`;
export const decimal = (value: number | null, digits = 2) =>
  value === null ? "–" : value.toFixed(digits);
export const years = (age: number | null) => (age === null ? "–" : String(Math.floor(age)));

/** +62%, −18%, 0%. Very large rises read better as a multiple: ×14. */
export function effect(percent: number): string {
  if (percent >= 900) return `×${grouped.format(percent / 100 + 1)}`;
  const rounded = Math.round(percent);
  if (rounded === 0) return "0%";
  return rounded > 0 ? `+${rounded}%` : `−${-rounded}%`;
}

export function comparison(predicted: number, market: number | null): string | null {
  if (!market) return null;
  const ratio = predicted / market;
  const percent = Math.round((ratio - 1) * 100);
  if (percent === 0) return "The model agrees with Transfermarkt.";
  if (ratio >= 2)
    return `The model puts him at ${ratio >= 10 ? grouped.format(ratio) : trim(ratio, 1)} times Transfermarkt’s figure.`;
  return `The model puts him ${Math.abs(percent)}% ${percent > 0 ? "above" : "below"} Transfermarkt.`;
}

export function longDate(iso: string): string {
  const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(date);
}

/** Joined with dots, breaking only between items. */
export const line = (...items: (string | null)[]) =>
  items
    .filter(Boolean)
    .map((item) => item!.replaceAll(" ", "\u00a0"))
    .join(" · ");

const NOUNS: Record<string, string> = {
  Attack: "Attacker",
  Midfield: "Midfielder",
  Defender: "Defender",
  Goalkeeper: "Goalkeeper",
};
export const positionName = (position: string) => NOUNS[position] ?? position;

export function initials(name: string): string {
  const words = name.split(/[\s-]+/).filter(Boolean);
  const first = words[0]?.[0] ?? "?";
  const last = words.length > 1 ? (words.at(-1)?.[0] ?? "") : "";
  return (first + last).toLocaleUpperCase("en");
}
