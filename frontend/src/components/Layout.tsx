import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigationType } from "react-router";
import { type Health, useApi } from "../api";
import { longDate } from "../format";

export const APP_NAME = "Pitchworth";

export function useTitle(title: string | null) {
  useEffect(() => {
    document.title = title ? `${title} | ${APP_NAME}` : APP_NAME;
  }, [title]);
}

function savedTheme(): string | null {
  try {
    return localStorage.getItem("theme");
  } catch {
    return null;
  }
}

function ThemeToggle() {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme ?? "light");
  const next = theme === "dark" ? "light" : "dark";

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Follow the system until the visitor picks a theme.
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const follow = () => !savedTheme() && setTheme(media.matches ? "dark" : "light");
    media.addEventListener("change", follow);
    return () => media.removeEventListener("change", follow);
  }, []);

  return (
    <button
      type="button"
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      onClick={() => {
        setTheme(next);
        try {
          localStorage.setItem("theme", next);
        } catch {
          // Private browsing: the choice lasts until the page closes.
        }
      }}
      className="-mr-3 grid size-11 place-items-center rounded text-muted hover:text-ink"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5">
        <circle cx="10" cy="10" r="7" className="fill-none stroke-current stroke-2" />
        <path d="M10 3a7 7 0 0 1 0 14z" className="fill-current" />
      </svg>
    </button>
  );
}

const PAGES = [
  ["/explore", "Explore"],
  ["/compare", "Compare"],
  ["/about", "About"],
] as const;

/** Scroll position of each history entry. */
const positions = new Map<string, number>();

export function Layout() {
  const { key, pathname } = useLocation();
  const { data } = useApi<Health>("/api/health");

  const isPop = useNavigationType() === "POP";
  const shown = useRef({ key, pathname });

  useEffect(() => {
    const save = () => positions.set(shown.current.key, window.scrollY);
    window.addEventListener("scroll", save, { passive: true });
    return () => window.removeEventListener("scroll", save);
  }, []);

  // New pages start at the top. Back and Forward return to where the visitor was.
  useLayoutEffect(() => {
    const samePage = shown.current.pathname === pathname;
    shown.current = { key, pathname };
    const saved = positions.get(key);
    if (isPop && saved !== undefined) window.scrollTo(0, saved);
    else if (!isPop && !samePage) window.scrollTo(0, 0);
  }, [key, pathname, isPop]);

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-30 bg-accent px-4 py-3 text-on-accent focus:not-sr-only focus:absolute"
      >
        Skip to content
      </a>
      <header className="border-b border-line">
        <div className="page flex flex-wrap items-center justify-between">
          <Link to="/" className="py-3 font-display text-2xl font-bold tracking-tight">
            {APP_NAME}
          </Link>
          <nav aria-label="Main" className="flex flex-wrap items-center">
            {PAGES.map(([to, label]) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `px-1.5 py-3 text-sm font-medium underline-offset-8 sm:px-4 ${
                    isActive
                      ? "text-ink underline decoration-accent decoration-2"
                      : "text-muted hover:text-ink"
                  }`
                }
              >
                {label}
              </NavLink>
            ))}
            <ThemeToggle />
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="page flex-1 outline-none">
        <Outlet />
      </main>
      <footer className="mt-16 border-t border-line">
        <p className="page py-6 text-sm text-muted">
          {data && `Stats up to ${longDate(data.as_of)}. `}Estimates only, not transfer fees.
        </p>
      </footer>
    </div>
  );
}
