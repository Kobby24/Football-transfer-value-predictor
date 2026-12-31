import { useCallback, useEffect, useState } from "react";

export type PlayerSummary = {
  player_id: number;
  name: string;
  current_club_name: string | null;
  position: string;
  league: string | null;
  league_name: string | null;
  age: number | null;
  goals: number | null;
  assists: number | null;
  minutes: number | null;
  market_value_in_eur: number | null;
  predicted_value: number;
  photo_url: string | null;
  enough_minutes: boolean;
};

export type Photo = {
  image_url: string;
  author: string | null;
  license: string | null;
  license_url: string | null;
  source_url: string | null;
};

export type Effect = { group: string; log_effect: number; percent: number };

export type ControlName = "goals" | "assists" | "minutes" | "age";

export type Player = PlayerSummary & {
  goals_p90: number | null;
  assists_p90: number | null;
  minutes_per_app: number | null;
  intl_cup_minutes: number | null;
  team_scored_pg: number | null;
  team_conceded_pg: number | null;
  yellows_p90: number | null;
  reds_p90: number | null;
  height: number | null;
  low: number;
  high: number;
  photo: Photo | null;
  explanation: Effect[];
  position_average: number | null;
  what_if: {
    enabled: boolean;
    controls: Record<ControlName, { min: number; max: number; used: boolean }>;
  };
};

export type WhatIfResult = {
  predicted_value: number;
  low: number;
  high: number;
  change_eur: number;
  change_percent: number;
  stats: Record<"goals_p90" | "assists_p90", number | null>;
};

export type PlayerList = { players: PlayerSummary[]; total: number; page: number; pages: number };
export type Filters = { positions: string[]; leagues: { code: string; name: string }[] };
export type Health = { as_of: string; player_count: number };
export type PhotoCredit = Omit<Photo, "image_url"> & { player_id: number; name: string };

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`Request failed (${status})`);
  }
}

export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) throw new ApiError(response.status);
  return (await response.json()) as T;
}

// Recently loaded answers, so Back shows a page at once and at its old scroll position.
const CACHE_MS = 5 * 60_000;
const CACHE_SIZE = 60;
const cache = new Map<string, { data: unknown; time: number }>();

function cached<T>(url: string | null): T | null {
  const entry = url ? cache.get(url) : undefined;
  return entry && Date.now() - entry.time < CACHE_MS ? (entry.data as T) : null;
}

function remember(url: string, data: unknown) {
  cache.delete(url);
  cache.set(url, { data, time: Date.now() });
  const oldest = cache.keys().next().value;
  if (cache.size > CACHE_SIZE && oldest !== undefined) cache.delete(oldest);
}

type State<T> = { url: string | null; data: T | null; error: Error | null };

/**
 * Load JSON from a URL. Out-of-date responses are dropped.
 * With `keep`, the old data stays available (as `data`) while new data loads.
 */
export function useApi<T>(url: string | null, keep = false) {
  const [state, setState] = useState<State<T>>(() => {
    const data = cached<T>(url);
    return { url: data === null ? null : url, data, error: null };
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!url) return;
    const known = cached<T>(url);
    if (known !== null) {
      setState((old) =>
        old.url === url && old.data === known ? old : { url, data: known, error: null },
      );
      return;
    }
    const controller = new AbortController();
    request<T>(url, { signal: controller.signal }).then(
      (data) => {
        remember(url, data);
        if (!controller.signal.aborted) setState({ url, data, error: null });
      },
      (error: Error) => !controller.signal.aborted && setState({ url, data: null, error }),
    );
    return () => controller.abort();
  }, [url, attempt]);

  const retry = useCallback(() => {
    setState({ url: null, data: null, error: null });
    setAttempt((n) => n + 1);
  }, []);

  const current = state.url === url;
  return {
    data: url && (current || keep) ? state.data : null,
    error: current ? state.error : null,
    loading: url !== null && !current,
    retry,
  };
}
