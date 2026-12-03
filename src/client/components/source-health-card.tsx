import type { SourceDetail } from "../../shared/source-types";

export function SourceHealthCard({ source }: { source: SourceDetail }) {
  const machine = source.machineAvailability === "supplied" ? "Supplied" : source.machineAvailability === "not_supplied" ? "Not supplied" : "Unknown";
  return (
    <section className="source-health-card" aria-label="Source health summary">
      <div className="source-health-metrics">
        <div><span>Trust</span><strong>{source.trustStatus}</strong></div>
        <div><span>Coverage</span><strong>{source.coverageStart && source.coverageEnd ? `${source.coverageStart} → ${source.coverageEnd}` : "No retained coverage"}</strong></div>
        <div><span>Machine numbers</span><strong>{machine}</strong></div>
        <div><span>Connector state</span><strong>{source.connector ? (source.connector.enabled ? "Enabled" : "Disabled") : "Not configured"}</strong></div>
        <div><span>Last probe</span><strong>{source.lastProbeAt ?? "Never"}</strong></div>
      </div>
      <div className="metric-pills" aria-label="Observation counts">
        <span>{source.resolvedCount} resolved</span>
        <span>{source.excludedCount} excluded</span>
        <span>{source.unresolvedCount} unresolved</span>
        <span>{source.invalidCount} invalid</span>
      </div>
      {source.schemaDrift && <p className="source-warning" role="status">Schema drift detected. Automatic normalization needs review.</p>}
      {source.correctionCandidateCount > 0 && <p className="source-warning" role="status">{source.correctionCandidateCount} correction candidate{source.correctionCandidateCount === 1 ? "" : "s"} require review.</p>}
      {source.latestError && <p className="source-error-summary">Latest source warning: {source.latestError}</p>}
    </section>
  );
}
