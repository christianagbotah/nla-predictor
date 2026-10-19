import type { ClientDraw } from "../api";
import { SourceStatus } from "./source-status";

export interface DrawCardProps {
  draw: ClientDraw;
  sorted: boolean;
}

function values(numbers: number[] | null, sorted: boolean): number[] | null {
  if (numbers === null) return null;
  return sorted ? [...numbers].sort((left, right) => left - right) : numbers;
}

function NumberStrip({ label, numbers }: { label: string; numbers: number[] | null }) {
  return (
    <div className="archive-number-strip">
      <strong>{label}</strong>
      {numbers === null ? (
        <span>Not supplied</span>
      ) : (
        <ol aria-label={label}>
          {numbers.map((number, index) => <li key={`${label}-${index}-${number}`}>{number}</li>)}
        </ol>
      )}
    </div>
  );
}

export function DrawCard({ draw, sorted }: DrawCardProps) {
  return (
    <article className="archive-card">
      <header>
        <div>
          <h2>{draw.gameName}</h2>
          <p>{draw.drawDate}{draw.drawTime ? ` · ${draw.drawTime}` : ""}</p>
        </div>
        <span className="verified-pill">Verified record</span>
      </header>
      <NumberStrip label={`Winning numbers for ${draw.gameName}`} numbers={values(draw.winningNumbers, sorted)} />
      <NumberStrip label={`Machine numbers for ${draw.gameName}`} numbers={values(draw.machineNumbers, sorted)} />
      <SourceStatus draw={draw} />
    </article>
  );
}
