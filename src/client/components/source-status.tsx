import type { ClientDraw } from "../api";

export interface SourceStatusProps {
  draw: ClientDraw;
}

function displayTime(value: string | null): string {
  if (!value) return "Not supplied";
  return value.replace("T", " ").replace("Z", " UTC");
}

export function SourceStatus({ draw }: SourceStatusProps) {
  return (
    <section className="source-status" aria-label="Result source and verification">
      <div>
        <span className="source-status__label">Source</span>
        <strong>{draw.source.name}</strong>
      </div>
      <div>
        <span className="source-status__label">Order</span>
        <strong>{draw.orderStatus === "confirmed" ? "Source order confirmed" : "Source order not confirmed"}</strong>
      </div>
      <div>
        <span className="source-status__label">Verified status</span>
        <strong>Published revision {draw.revisionNumber}</strong>
      </div>
      <div>
        <span className="source-status__label">Updated</span>
        <strong>{displayTime(draw.publishedAt ?? draw.source.acquiredAt)}</strong>
      </div>
    </section>
  );
}
