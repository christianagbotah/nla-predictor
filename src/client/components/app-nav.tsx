const destinations = [
  { path: "/", label: "Today", short: "T" },
  { path: "/archive", label: "Archive", short: "A" },
  { path: "/analyse", label: "Analyse", short: "AI" },
  { path: "/my-book", label: "My Book", short: "B" },
] as const;

export interface AppNavProps {
  currentPath: string;
  onNavigate: (path: string) => void;
}

export function AppNav({ currentPath, onNavigate }: AppNavProps) {
  return (
    <nav className="app-nav" aria-label="Primary">
      {destinations.map((destination) => {
        const current = currentPath === destination.path;
        return (
          <button
            className={`app-nav__item${current ? " app-nav__item--active" : ""}`}
            type="button"
            key={destination.path}
            aria-current={current ? "page" : undefined}
            onClick={() => onNavigate(destination.path)}
          >
            <span className="app-nav__icon" aria-hidden="true">{destination.short}</span>
            <span>{destination.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
