import { useEffect, useState } from "react";
import type { ClientDraw, GameSummary, LotteryApi } from "../api";
import { ArchiveFilters, type ArchiveFilterState } from "../components/archive-filters";
import { DataStatusBanner } from "../components/data-status-banner";
import { DrawCard } from "../components/draw-card";

export interface ArchivePageProps {
  api: LotteryApi;
}

const EMPTY_FILTERS: ArchiveFilterState = {
  gameSlug: "",
  from: "",
  to: "",
  number: "",
  numberField: "either",
};

function queryFilters(filters: ArchiveFilterState) {
  const number = filters.number.trim() === "" ? undefined : Number(filters.number);
  return {
    ...(filters.gameSlug ? { gameSlug: filters.gameSlug } : {}),
    ...(filters.from ? { from: filters.from } : {}),
    ...(filters.to ? { to: filters.to } : {}),
    ...(number !== undefined && Number.isInteger(number) ? { number } : {}),
    numberField: filters.numberField,
    page: 1,
    pageSize: 25,
  };
}

function writeShareableQuery(filters: ArchiveFilterState) {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams();
  if (filters.gameSlug) params.set("game", filters.gameSlug);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.number) params.set("number", filters.number);
  if (filters.numberField !== "either") params.set("numberField", filters.numberField);
  const query = params.toString();
  window.history.replaceState({}, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
}

export function ArchivePage({ api }: ArchivePageProps) {
  const [games, setGames] = useState<GameSummary[]>([]);
  const [filters, setFilters] = useState<ArchiveFilterState>(EMPTY_FILTERS);
  const [items, setItems] = useState<ClientDraw[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sorted, setSorted] = useState(false);

  const search = async (nextFilters: ArchiveFilterState, share = false) => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.searchDraws(queryFilters(nextFilters));
      setItems(result.items);
      if (share) writeShareableQuery(nextFilters);
    } catch (reason) {
      setItems([]);
      setError(reason instanceof Error ? reason.message : "Archive search failed.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    let active = true;
    api.getGames().then((result) => { if (active) setGames(result); }).catch(() => { if (active) setGames([]); });
    search(EMPTY_FILTERS).catch(() => undefined);
    return () => { active = false; };
  }, [api]);

  const containsSynthetic = items.some((item) => item.dataStatus === "synthetic");

  return (
    <main className="page page--archive" id="main-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Verified records</span>
          <h1>Archive</h1>
        </div>
        <p>Search only reviewed, published draw revisions.</p>
      </div>

      {containsSynthetic && <DataStatusBanner status="synthetic" />}

      <section className="coverage-note" aria-label="Archive coverage note">
        <strong>Coverage note</strong>
        <span>Archive coverage includes only reviewed, published revisions; missing dates can represent source or verification gaps.</span>
      </section>

      <ArchiveFilters
        games={games}
        value={filters}
        onChange={setFilters}
        onSubmit={() => { void search(filters, true); }}
        busy={busy}
      />

      <div className="archive-toolbar">
        <span>{items.length} published {items.length === 1 ? "draw" : "draws"}</span>
        <button className="secondary-button" type="button" onClick={() => setSorted((value) => !value)}>
          {sorted ? "Source-order view" : "Sorted view"}
        </button>
      </div>
      {sorted && <p className="view-note">Sorted for viewing only — source order is preserved in the record.</p>}

      {busy && items.length === 0 ? (
        <section className="state-card" aria-live="polite">Searching published archive…</section>
      ) : error ? (
        <section className="state-card state-card--error" role="alert"><h2>Archive could not be loaded.</h2><p>{error}</p></section>
      ) : items.length === 0 ? (
        <section className="state-card"><h2>No published draws matched these filters.</h2><p>Change the filters or try again after more records have been verified.</p></section>
      ) : (
        <section className="archive-results" aria-label="Archive results">
          {items.map((draw) => <DrawCard key={draw.drawId} draw={draw} sorted={sorted} />)}
        </section>
      )}
    </main>
  );
}
