import type { PermissionDimension, PermissionStatus } from "../../shared/source-types";

const DIMENSIONS: Array<{ id: PermissionDimension; label: string }> = [
  { id: "retrieval", label: "Retrieval" },
  { id: "persistence", label: "Persistence" },
  { id: "redistribution", label: "Redistribution" },
  { id: "training", label: "Training" },
];

export function SourcePermissionGrid({ permissions }: { permissions: Record<PermissionDimension, PermissionStatus> }) {
  return (
    <section className="permission-grid" aria-label="Permission status">
      {DIMENSIONS.map(({ id, label }) => (
        <div className="permission-tile" key={id}>
          <span>{label}</span>
          <strong>{permissions[id]}</strong>
        </div>
      ))}
    </section>
  );
}
