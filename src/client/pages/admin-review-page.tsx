import { useEffect, useState } from "react";
import type { AdminApi } from "../admin-api";
import type { AdminReviewItem, RevisionHistoryItem } from "../../server/repositories/admin-store";

export interface AdminReviewPageProps {
  api: AdminApi;
}

type PendingAction = { type: "publish" | "reject"; review: AdminReviewItem } | null;

export function AdminReviewPage({ api }: AdminReviewPageProps) {
  const [reviews, setReviews] = useState<AdminReviewItem[]>([]);
  const [history, setHistory] = useState<Record<string, RevisionHistoryItem[]>>({});
  const [actor, setActor] = useState("");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState<PendingAction>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);

  const load = async () => {
    setBusy(true);
    setError(null);
    try {
      const openReviews = await api.listReviews();
      setReviews(openReviews);
      const entries = await Promise.all(openReviews.map(async (review) => [review.drawId, await api.getHistory(review.drawId)] as const));
      setHistory(Object.fromEntries(entries));
    } catch (reasonValue) {
      setError(reasonValue instanceof Error ? reasonValue.message : "Review queue could not be loaded.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => { void load(); }, [api]);

  const prepare = (type: "publish" | "reject", review: AdminReviewItem) => {
    setMessage(null);
    setError(null);
    if (!actor.trim()) {
      setError("Enter the review actor before making a decision.");
      return;
    }
    if (type === "reject" && !reason.trim()) {
      setError("Enter a rejection reason before rejecting a revision.");
      return;
    }
    setPending({ type, review });
  };

  const confirm = async () => {
    if (!pending) return;
    setBusy(true);
    setError(null);
    try {
      if (pending.type === "publish") {
        const result = await api.publishRevision(pending.review.incomingRevisionId, actor.trim(), reason.trim());
        setMessage(result.supersededRevisionId
          ? `Revision published. Previous published revision: ${result.supersededRevisionId}.`
          : "Revision published.");
      } else {
        await api.rejectRevision(pending.review.incomingRevisionId, actor.trim(), reason.trim());
        setMessage("Revision rejected.");
      }
      setPending(null);
    } catch (reasonValue) {
      setError(reasonValue instanceof Error ? reasonValue.message : "Review decision failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page page--admin" id="main-content">
      <div className="page-heading">
        <div><span className="eyebrow">Private administration</span><h1>Review queue</h1></div>
        <p>Reconcile conflicts without deleting or silently replacing prior revisions.</p>
      </div>

      <section className="admin-panel review-controls">
        <label className="field-stack">
          <span>Review actor</span>
          <input aria-label="Review actor" value={actor} onChange={(event) => setActor(event.target.value)} placeholder="name or email" />
        </label>
        <label className="field-stack">
          <span>Decision reason</span>
          <textarea aria-label="Decision reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Required when rejecting; recommended for corrections." />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        {message && <p className="commit-summary" role="status">{message}</p>}
      </section>

      {busy && reviews.length === 0 ? (
        <section className="state-card">Loading review queue…</section>
      ) : reviews.length === 0 ? (
        <section className="state-card"><h2>No open review items.</h2><p>New conflicts and duplicate-source checks will appear here.</p></section>
      ) : (
        <section className="review-list" aria-label="Open review items">
          {reviews.map((review) => (
            <article className="review-card" key={review.id}>
              <header>
                <div><span className="eyebrow">{review.kind === "conflict" ? "Open conflict" : "Review item"}</span><h2>{review.kind === "conflict" ? "Conflict review" : "Record review"}</h2></div>
                <span className="preview-badge">{review.status}</span>
              </header>
              <p className="review-reason">{review.reason}</p>

              <div className="revision-compare">
                <section><span>Incoming revision</span><strong>{review.incomingRevisionId}</strong></section>
                <section><span>Currently published revision</span><strong>{review.publishedRevisionId ?? "None"}</strong></section>
              </div>

              <section className="history-list" aria-label={`Revision history for ${review.drawId}`}>
                <h3>Revision history</h3>
                {(history[review.drawId] ?? []).map((item, index) => (
                  <div className="history-item" key={`${item.revisionId}-${item.action ?? "record"}-${index}`}>
                    <strong>Revision {item.revisionNumber} · {item.verificationState}</strong>
                    <span>{item.action ?? "recorded"}{item.actor ? ` · ${item.actor}` : ""}</span>
                    {item.reason && <span>{item.reason}</span>}
                  </div>
                ))}
              </section>

              <div className="review-actions">
                <button className="primary-button" type="button" disabled={busy} onClick={() => prepare("publish", review)}>Publish incoming revision</button>
                <button className="danger-button" type="button" disabled={busy} onClick={() => prepare("reject", review)}>Reject incoming revision</button>
              </div>
            </article>
          ))}
        </section>
      )}

      {pending && (
        <div className="confirmation-bar" role="dialog" aria-label={`${pending.type} confirmation`}>
          <span>{pending.type === "publish" ? "Publish this incoming revision and preserve the prior revision in history?" : "Reject this incoming revision with the reason entered above?"}</span>
          <div>
            <button className={pending.type === "publish" ? "primary-button" : "danger-button"} type="button" onClick={() => { void confirm(); }}>
              {pending.type === "publish" ? "Confirm publish" : "Confirm reject"}
            </button>
            <button className="secondary-button" type="button" onClick={() => setPending(null)}>Cancel</button>
          </div>
        </div>
      )}
    </main>
  );
}
