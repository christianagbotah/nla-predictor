import { useEffect, useState } from "react";
import { defaultAdminApi, type AdminApi } from "./admin-api";
import { defaultApi, type LotteryApi } from "./api";
import { AppNav } from "./components/app-nav";
import { AdminImportPage } from "./pages/admin-import-page";
import { AdminLoginPage } from "./pages/admin-login-page";
import { AdminReviewPage } from "./pages/admin-review-page";
import { AdminSourcesPage } from "./pages/admin-sources-page";
import { ArchivePage } from "./pages/archive-page";
import { ComingSoonPage } from "./pages/coming-soon-page";
import { TodayPage } from "./pages/today-page";

export interface AppProps {
  api?: LotteryApi;
  adminApi?: AdminApi;
  initialPath?: string;
}

function normalizePath(path: string): string {
  if (path === "" || path === "/today") return "/";
  return path;
}

export function App({ api = defaultApi, adminApi = defaultAdminApi, initialPath }: AppProps) {
  const [path, setPath] = useState(() => normalizePath(initialPath ?? window.location.pathname));
  const [adminAuthenticated, setAdminAuthenticated] = useState(false);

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

  const renderAdmin = () => {
    if (!adminAuthenticated) {
      return (
        <AdminLoginPage
          api={adminApi}
          onAuthenticated={() => {
            setAdminAuthenticated(true);
            navigate("/admin/imports");
          }}
        />
      );
    }

    return (
      <div className="admin-workspace">
        <nav className="admin-subnav" aria-label="Admin">
          <button type="button" className={path === "/admin/imports" ? "is-active" : ""} onClick={() => navigate("/admin/imports")}>Imports</button>
          <button type="button" className={path === "/admin/reviews" ? "is-active" : ""} onClick={() => navigate("/admin/reviews")}>Reviews</button>
          <button type="button" className={path === "/admin/sources" ? "is-active" : ""} onClick={() => navigate("/admin/sources")}>Sources</button>
          <button type="button" onClick={() => { void adminApi.logout().finally(() => { setAdminAuthenticated(false); navigate("/admin"); }); }}>Sign out</button>
        </nav>
        {path === "/admin/reviews" ? <AdminReviewPage api={adminApi} /> : path === "/admin/sources" ? <AdminSourcesPage api={adminApi} /> : <AdminImportPage api={adminApi} />}
      </div>
    );
  };

  let content;
  if (path === "/") {
    content = <TodayPage api={api} />;
  } else if (path === "/archive") {
    content = <ArchivePage api={api} />;
  } else if (path === "/analyse") {
    content = <ComingSoonPage title="Analyse" />;
  } else if (path === "/my-book") {
    content = <ComingSoonPage title="My Book" />;
  } else if (path === "/admin" || path === "/admin/imports" || path === "/admin/reviews" || path === "/admin/sources") {
    content = renderAdmin();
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
