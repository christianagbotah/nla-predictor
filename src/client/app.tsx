import { useEffect, useState } from "react";
import { defaultApi, type LotteryApi } from "./api";
import { AppNav } from "./components/app-nav";
import { ComingSoonPage } from "./pages/coming-soon-page";
import { TodayPage } from "./pages/today-page";

export interface AppProps {
  api?: LotteryApi;
  initialPath?: string;
}

function normalizePath(path: string): string {
  if (path === "" || path === "/today") return "/";
  return path;
}

export function App({ api = defaultApi, initialPath }: AppProps) {
  const [path, setPath] = useState(() => normalizePath(initialPath ?? window.location.pathname));

  useEffect(() => {
    if (initialPath !== undefined) return;
    const onPopState = () => setPath(normalizePath(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [initialPath]);

  const navigate = (nextPath: string) => {
    const normalized = normalizePath(nextPath);
    if (initialPath === undefined) window.history.pushState({}, "", normalized);
    setPath(normalized);
  };

  let content;
  if (path === "/") {
    content = <TodayPage api={api} />;
  } else if (path === "/archive") {
    content = <ComingSoonPage title="Archive" description="Archive search is the next Stage 1 screen and will use only published revisions." />;
  } else if (path === "/analyse") {
    content = <ComingSoonPage title="Analyse" />;
  } else if (path === "/my-book") {
    content = <ComingSoonPage title="My Book" />;
  } else {
    content = <TodayPage api={api} />;
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="app-header">
        <button className="brand" type="button" onClick={() => navigate("/")} aria-label="NLA Predictor home">
          <span className="brand__mark" aria-hidden="true">NP</span>
          <span>
            <strong>NLA Predictor</strong>
            <small>Verified draw research portal</small>
          </span>
        </button>
        <span className="preview-badge">Private preview</span>
      </header>
      <div className="app-layout">
        <AppNav currentPath={path} onNavigate={navigate} />
        <div className="app-content">{content}</div>
      </div>
    </div>
  );
}
