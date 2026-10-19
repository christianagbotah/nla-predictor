import type { GameSummary } from "../api";
import type { NumberField } from "../../server/repositories/draw-repository";

export interface ArchiveFilterState {
  gameSlug: string;
  from: string;
  to: string;
  number: string;
  numberField: NumberField;
}

export interface ArchiveFiltersProps {
  games: GameSummary[];
  value: ArchiveFilterState;
  onChange: (next: ArchiveFilterState) => void;
  onSubmit: () => void;
  busy?: boolean;
}

export function ArchiveFilters({ games, value, onChange, onSubmit, busy = false }: ArchiveFiltersProps) {
  const update = <K extends keyof ArchiveFilterState>(key: K, next: ArchiveFilterState[K]) => {
    onChange({ ...value, [key]: next });
  };

  return (
    <form className="archive-filters" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
      <label>
        <span>Game</span>
        <select aria-label="Game" value={value.gameSlug} onChange={(event) => update("gameSlug", event.target.value)}>
          <option value="">All games</option>
          {games.map((game) => <option key={game.slug} value={game.slug}>{game.name}</option>)}
        </select>
      </label>
      <label>
        <span>From date</span>
        <input aria-label="From date" type="date" value={value.from} onChange={(event) => update("from", event.target.value)} />
      </label>
      <label>
        <span>To date</span>
        <input aria-label="To date" type="date" value={value.to} onChange={(event) => update("to", event.target.value)} />
      </label>
      <label>
        <span>Number</span>
        <input aria-label="Number" inputMode="numeric" min="1" max="90" type="number" value={value.number} onChange={(event) => update("number", event.target.value)} />
      </label>
      <label>
        <span>Search in</span>
        <select aria-label="Search in" value={value.numberField} onChange={(event) => update("numberField", event.target.value as NumberField)}>
          <option value="either">Winning or machine</option>
          <option value="winning">Winning numbers</option>
          <option value="machine">Machine numbers</option>
        </select>
      </label>
      <button className="primary-button" type="submit" disabled={busy}>{busy ? "Searching…" : "Search archive"}</button>
    </form>
  );
}
