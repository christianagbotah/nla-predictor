import type { ClientDraw } from "../api";
import { DrawCard } from "./draw-card";

export interface DrawDetailProps {
  draw: ClientDraw;
  sorted: boolean;
}

export function DrawDetail({ draw, sorted }: DrawDetailProps) {
  return (
    <section className="draw-detail" aria-label={`Draw detail for ${draw.gameName} ${draw.drawDate}`}>
      <DrawCard draw={draw} sorted={sorted} />
      <dl className="draw-detail__provenance">
        <div><dt>Source event</dt><dd>{draw.source.sourceEventId ?? "Not supplied"}</dd></div>
        <div><dt>Evidence reference</dt><dd>{draw.source.evidenceRef ?? "Not supplied"}</dd></div>
        <div><dt>Source published</dt><dd>{draw.source.sourcePublishedAt ?? "Not supplied"}</dd></div>
        <div><dt>Acquired</dt><dd>{draw.source.acquiredAt}</dd></div>
      </dl>
    </section>
  );
}
