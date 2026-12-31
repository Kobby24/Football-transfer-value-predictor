import { money } from "../format";

export type Values = {
  predicted_value: number;
  low: number;
  high: number;
  market_value_in_eur: number | null;
};

/** Smallest and largest value to draw, with a little air at both ends. */
export function valueDomain(items: Values[]): [number, number] {
  const all = items.flatMap((v) => [v.low, v.high, v.market_value_in_eur || v.low]);
  return [Math.min(...all) / 1.2, Math.max(...all) * 1.2];
}

/**
 * The likely range, the model's value and Transfermarkt's value on one line.
 * The scale is logarithmic, like the model: equal distances are equal percentages.
 */
export function ValueBar(props: {
  values: Values;
  domain?: [number, number];
  /** For narrow columns: on phones, put each label above its value. */
  compact?: boolean;
}) {
  const { values, domain, compact = false } = props;
  const [min, max] = domain ?? valueDomain([values]);
  const at = (value: number) => (Math.log(value / min) / Math.log(max / min)) * 100;
  const market = values.market_value_in_eur || null;
  const { low, high, predicted_value: predicted } = values;

  return (
    <figure>
      <div className="relative h-10" aria-hidden="true">
        <div className="absolute inset-x-0 top-1/2 h-px bg-line" />
        <div
          className="absolute top-1/2 h-3 -translate-y-1/2 rounded-full bg-track"
          style={{ left: `${at(low)}%`, width: `${at(high) - at(low)}%` }}
        />
        {market && (
          <div
            className="absolute inset-y-0 w-[3px] -translate-x-1/2 rounded-full bg-ink"
            style={{ left: `${at(market)}%` }}
          />
        )}
        <div
          className="absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bg bg-accent"
          style={{ left: `${at(predicted)}%` }}
        />
      </div>
      <figcaption
        className={`mt-2 flex flex-wrap gap-x-6 gap-y-1.5 text-sm ${compact ? "max-sm:flex-col" : ""}`}
      >
        <Key
          compact={compact}
          mark={<span className="h-2.5 w-5 rounded-full bg-track" />}
          label="Likely range"
        >
          {money(low)} to {money(high)}
        </Key>
        <Key
          compact={compact}
          mark={<span className="size-3 rounded-full bg-accent" />}
          label="Model"
        >
          {money(predicted)}
        </Key>
        {market && (
          <Key
            compact={compact}
            mark={<span className="h-4 w-[3px] rounded-full bg-ink" />}
            label="Transfermarkt"
          >
            {money(market)}
          </Key>
        )}
      </figcaption>
      {!compact && (
        <p className="mt-2 text-xs text-muted">
          Equal distances on this line are equal percentages.
        </p>
      )}
    </figure>
  );
}

function Key(props: {
  compact: boolean;
  mark: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className="inline-flex w-5 shrink-0 justify-center">
        {props.mark}
      </span>
      <span className={props.compact ? "max-sm:flex max-sm:flex-col" : ""}>
        <span className="text-muted">{props.label}</span>{" "}
        <span className="font-semibold">{props.children}</span>
      </span>
    </span>
  );
}
