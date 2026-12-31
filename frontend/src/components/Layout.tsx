import { useEffect, useState } from "react";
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
      className="grid size-11 place-items-center rounded text-muted hover:text-ink"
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

export function Layout() {
  const { pathname } = useLocation();
  const { data } = useApi<Health>("/api/health");

  // New pages start at the top. Back and Forward keep the browser's own position.
  const isPop = useNavigationType() === "POP";
  useEffect(() => {
    if (!isPop) window.scrollTo(0, 0);
  }, [pathname, isPop]);

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-30 bg-accent px-4 py-3 text-on-accent focus:not-sr-only focus:absolute"
      >
        Skip to content
      </a>
      <header className="border-b border-line">
        <div className="page flex items-center justify-between gap-2">
          <Link to="/" className="py-3 font-display text-2xl font-bold tracking-tight">
            {APP_NAME}
          </Link>
          <nav aria-label="Main" className="flex items-center">
            {PAGES.map(([to, label]) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `px-2 py-3 text-sm font-medium underline-offset-8 sm:px-4 ${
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
