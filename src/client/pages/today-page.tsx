import { useEffect, useState } from "react";
import type { ClientDraw, LotteryApi } from "../api";
import { DataStatusBanner } from "../components/data-status-banner";
import { NumberRow } from "../components/number-row";
import { SourceStatus } from "../components/source-status";

export interface TodayPageProps {
  api: LotteryApi;
}

function readableDate(date: string, time: string | null): string {
  return time ? `${date} · ${time}` : date;
}

export function TodayPage({ api }: TodayPageProps) {
  const [draw, setDraw] = useState<ClientDraw | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api.getLatest()
      .then((value) => {
        if (active) setDraw(value);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setError(reason instanceof Error ? reason.message : "Latest result could not be loaded.");
        setDraw(null);
      });
    return () => { active = false; };
  }, [api]);

  return (
    <main className="page page--today" id="main-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Verified records</span>
          <h1>Today</h1>
        </div>
        <p>Latest published draw in the archive.</p>
      </div>

      {draw?.dataStatus && <DataStatusBanner status={draw.dataStatus} />}

      {draw === undefined ? (
        <section className="state-card" aria-live="polite">Loading latest verified result…</section>
      ) : draw === null ? (
        <section className="state-card" aria-live="polite">
          <h2>No verified result is available yet.</h2>
          <p>{error ?? "The archive will show a result here only after a revision has been reviewed and published."}</p>
        </section>
      ) : (
        <article className="draw-card">
          <header className="draw-card__header">
            <div>
              <span className="eyebrow">Latest published result</span>
              <h2>{draw.gameName}</h2>
              <p>{readableDate(draw.drawDate, draw.drawTime)}</p>
            </div>
            <span className="verified-pill">Verified record</span>
          </header>

          <div className="draw-card__numbers">
            <NumberRow label="Winning numbers" numbers={draw.winningNumbers} variant="winning" />
            <NumberRow label="Machine numbers" numbers={draw.machineNumbers} variant="machine" />
          </div>

          <SourceStatus draw={draw} />
        </article>
      )}
    </main>
  );
}
