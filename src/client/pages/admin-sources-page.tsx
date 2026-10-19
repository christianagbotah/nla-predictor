import { useEffect, useMemo, useState } from "react";
import type { AdminApi } from "../admin-api";
import { SourceHealthCard } from "../components/source-health-card";
import { SourcePermissionGrid } from "../components/source-permission-grid";
import type { PermissionDimension, PermissionStatus, SourceDetail, SourceHealthSummary, SourceMappingKind } from "../../shared/source-types";
import type { PromotionPreview } from "../../shared/source-types";

export function AdminSourcesPage({ api }: { api: AdminApi }) {
  const [sources, setSources] = useState<SourceHealthSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SourceDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [operationActor, setOperationActor] = useState("");
  const [dimension, setDimension] = useState<PermissionDimension>("retrieval");
  const [permissionStatus, setPermissionStatus] = useState<PermissionStatus>("requested");
  const [actor, setActor] = useState("");
  const [evidenceRef, setEvidenceRef] = useState("");
  const [notes, setNotes] = useState("");
  const [mapRawName, setMapRawName] = useState("");
  const [mapKind, setMapKind] = useState<SourceMappingKind>("mapped");
  const [mapGameId, setMapGameId] = useState("");
  const [mapReason, setMapReason] = useState("");
  const [promotionPreview, setPromotionPreview] = useState<PromotionPreview[]>([]);
  const [selectedObservations, setSelectedObservations] = useState<string[]>([]);

  const loadSources = async () => {
    const items = await api.listSources();
    setSources(items);
    setSelectedId((current) => current && items.some((item) => item.sourceId === current) ? current : items[0]?.sourceId ?? null);
  };

  const loadDetail = async (id: string) => {
    setDetail(await api.getSource(id));
  };

  useEffect(() => {
    setError(null);
    void loadSources().catch((reason) => setError(reason instanceof Error ? reason.message : "Sources could not be loaded."));
  }, [api]);

  useEffect(() => {
    if (!selectedId) { setDetail(null); return; }
    setHistoryOpen(false);
    setPromotionPreview([]);
    setSelectedObservations([]);
    void loadDetail(selectedId).catch((reason) => setError(reason instanceof Error ? reason.message : "Source detail could not be loaded."));
  }, [api, selectedId]);

  const canAcquire = useMemo(() => detail?.permissions.retrieval === "granted" && detail.permissions.persistence === "granted", [detail]);

  const run = async (kind: "probe" | "acquire") => {
    if (!selectedId) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      if (kind === "acquire" && !operationActor.trim()) {
        setError("Admin actor is required for persistent acquisition.");
        return;
      }
      const result = kind === "probe" ? await api.probeSource(selectedId) : await api.acquireSource(selectedId, operationActor.trim());
      setMessage(`${kind === "probe" ? "Probe" : "Acquisition"} finished: ${result.observedRows} observed · ${result.excludedRows} excluded · ${result.unresolvedRows} unresolved · ${result.invalidRows} invalid.`);
      await loadDetail(selectedId);
      await loadSources();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Source operation failed.");
    } finally { setBusy(false); }
  };

  const appendPermission = async () => {
    if (!selectedId) return;
    if (!actor.trim() || !evidenceRef.trim() || !notes.trim()) {
      setError("Permission actor, evidence reference and notes are required for append-only history.");
      return;
    }
    setBusy(true); setError(null); setMessage(null);
    try {
      await api.appendPermission(selectedId, { dimension, status: permissionStatus, reviewer: actor.trim(), evidenceRef: evidenceRef.trim(), notes: notes.trim() });
      setMessage("Permission decision appended. Earlier decisions remain in history.");
      await loadDetail(selectedId);
      await loadSources();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Permission decision failed."); }
    finally { setBusy(false); }
  };

  const saveMapping = async () => {
    if (!selectedId || !mapRawName.trim()) { setError("Raw source game name is required."); return; }
    if (!operationActor.trim()) { setError("Admin actor is required for mapping changes."); return; }
    if (mapKind === "mapped" && !mapGameId.trim()) { setError("Canonical game ID is required for a mapped game."); return; }
    setBusy(true); setError(null);
    try {
      await api.updateSourceMapping(selectedId, mapRawName.trim(), { mappingKind: mapKind, canonicalGameId: mapKind === "mapped" ? mapGameId.trim() : null, reason: mapReason.trim() || null, active: true, actor: operationActor.trim() });
      setMessage("Explicit source mapping saved.");
      await loadDetail(selectedId);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Mapping update failed."); }
    finally { setBusy(false); }
  };

  const loadPromotionPreview = async () => {
    if (!selectedId) return;
    setBusy(true); setError(null);
    try { setPromotionPreview(await api.getPromotionPreview(selectedId)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Promotion preview failed."); }
    finally { setBusy(false); }
  };

  const stageSelected = async () => {
    if (!selectedId || selectedObservations.length === 0) return;
    if (!operationActor.trim()) { setError("Admin actor is required for promotion staging."); return; }
    setBusy(true); setError(null);
    try {
      const result = await api.promoteObservations(selectedId, selectedObservations, operationActor.trim());
      setMessage(`${result.staged} observation${result.staged === 1 ? "" : "s"} staged for review; none were auto-published.`);
      setSelectedObservations([]);
      setPromotionPreview(await api.getPromotionPreview(selectedId));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Promotion staging failed."); }
    finally { setBusy(false); }
  };

  return (
    <main className="page page--admin" id="main-content">
      <div className="page-heading">
        <div><span className="eyebrow">Private administration</span><h1>Source health</h1></div>
        <p>Inspect source compatibility, permission evidence and quarantined observations without treating technical access as authorization.</p>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p className="commit-summary" role="status">{message}</p>}

      <div className="source-admin-layout">
        <aside className="source-list" aria-label="Configured sources">
          {sources.map((source) => (
            <button key={source.sourceId} type="button" className={selectedId === source.sourceId ? "is-active" : ""} onClick={() => setSelectedId(source.sourceId)} aria-label={source.sourceName}>
              <strong>{source.sourceName}</strong><span>{source.trustStatus} · {source.connector?.adapterKey ?? "No connector"}</span>
            </button>
          ))}
          {sources.length === 0 && <p>No configured real-data sources.</p>}
        </aside>

        <div className="source-detail-pane">
          {!detail ? <section className="state-card">Select a source to inspect its health.</section> : <>
            <section className="admin-panel source-title-panel">
              <div><span className="eyebrow">{detail.sourceId}</span><h2>{detail.sourceName}</h2></div>
              <p>{detail.connector ? `${detail.connector.adapterKey} · adapter ${detail.connector.adapterVersion}` : "No connector configured"}</p>
              <label className="field-stack source-actor-field"><span>Admin actor for audited actions</span><input aria-label="Source admin actor" value={operationActor} onChange={(e) => setOperationActor(e.target.value)} placeholder="Your name or admin ID" /></label>
              <div className="review-actions source-action-row">
                <button className="primary-button" type="button" disabled={busy} onClick={() => void run("probe")}>Run transient probe</button>
                <button className="secondary-button" type="button" disabled={busy || !canAcquire} onClick={() => void run("acquire")}>Acquire results</button>
              </div>
              {!canAcquire && <p className="view-note">Acquisition stays disabled until retrieval and persistence permissions are both granted.</p>}
            </section>

            <SourceHealthCard source={detail} />
            <SourcePermissionGrid permissions={detail.permissions} />

            <section className="admin-panel">
              <div className="admin-panel__heading"><div><span className="eyebrow">Append-only audit</span><h2>Permission decision</h2></div></div>
              <div className="admin-form-grid">
                <label className="field-stack"><span>Dimension</span><select aria-label="Permission dimension" value={dimension} onChange={(e) => setDimension(e.target.value as PermissionDimension)}><option value="retrieval">Retrieval</option><option value="persistence">Persistence</option><option value="redistribution">Redistribution</option><option value="training">Training</option></select></label>
                <label className="field-stack"><span>Status</span><select aria-label="Permission decision status" value={permissionStatus} onChange={(e) => setPermissionStatus(e.target.value as PermissionStatus)}><option value="requested">Requested</option><option value="granted">Granted</option><option value="denied">Denied</option><option value="unknown">Unknown</option></select></label>
                <label className="field-stack"><span>Actor</span><input aria-label="Permission actor" value={actor} onChange={(e) => setActor(e.target.value)} /></label>
                <label className="field-stack"><span>Evidence reference</span><input aria-label="Permission evidence reference" value={evidenceRef} onChange={(e) => setEvidenceRef(e.target.value)} /></label>
                <label className="field-stack admin-file-field"><span>Notes</span><textarea aria-label="Permission notes" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
              </div>
              <div className="review-actions"><button className="primary-button" type="button" disabled={busy} onClick={() => void appendPermission()}>Append permission decision</button><button className="secondary-button" type="button" onClick={() => setHistoryOpen((value) => !value)}>{historyOpen ? "Hide permission history" : "Permission history"}</button></div>
              {historyOpen && <div className="history-list" aria-label="Permission history entries">{detail.permissionHistory.length === 0 ? <p>No permission decisions recorded.</p> : detail.permissionHistory.map((event) => <div className="history-item" key={event.id}><strong>{event.dimension} · {event.status}</strong><span>{event.reviewer ?? "Unknown actor"} · {event.createdAt}</span>{event.evidenceRef && <span>{event.evidenceRef}</span>}{event.notes && <span>{event.notes}</span>}</div>)}</div>}
            </section>

            <section className="admin-panel">
              <div className="admin-panel__heading"><div><span className="eyebrow">Append-only operations</span><h2>Administration audit</h2></div></div>
              <div className="history-list">{detail.recentAdminEvents.length === 0 ? <p>No audited source actions yet.</p> : detail.recentAdminEvents.map((event) => <div className="history-item" key={event.id}><strong>{event.action.replaceAll("_", " ")}</strong><span>{event.actor} · {event.createdAt}</span>{event.targetRef && <span>{event.targetRef}</span>}</div>)}</div>
            </section>

            <section className="admin-panel">
              <div className="admin-panel__heading"><div><span className="eyebrow">No fuzzy matching</span><h2>Explicit game mappings</h2></div></div>
              <div className="mapping-list">{detail.mappings.map((mapping) => <div className="mapping-row" key={mapping.id}><strong>{mapping.rawGameName}</strong><span>{mapping.mappingKind === "excluded" ? "Excluded" : mapping.canonicalGameId}</span></div>)}</div>
              <div className="admin-form-grid">
                <label className="field-stack"><span>Raw source game name</span><input aria-label="Raw source game name" value={mapRawName} onChange={(e) => setMapRawName(e.target.value)} /></label>
                <label className="field-stack"><span>Mapping type</span><select aria-label="Mapping type" value={mapKind} onChange={(e) => setMapKind(e.target.value as SourceMappingKind)}><option value="mapped">Mapped</option><option value="excluded">Excluded</option></select></label>
                <label className="field-stack"><span>Canonical game ID</span><input aria-label="Canonical game ID" disabled={mapKind === "excluded"} value={mapGameId} onChange={(e) => setMapGameId(e.target.value)} /></label>
                <label className="field-stack"><span>Reason</span><input aria-label="Mapping reason" value={mapReason} onChange={(e) => setMapReason(e.target.value)} /></label>
              </div>
              <button className="secondary-button" type="button" disabled={busy} onClick={() => void saveMapping()}>Save explicit mapping</button>
            </section>

            <section className="admin-panel">
              <div className="admin-panel__heading"><div><span className="eyebrow">Still requires review</span><h2>Promotion preview</h2></div></div>
              <button className="secondary-button" type="button" disabled={busy} onClick={() => void loadPromotionPreview()}>Review promotable observations</button>
              {promotionPreview.map((item) => <label className="promotion-row" key={item.observationId}><input type="checkbox" disabled={!item.promotable} checked={selectedObservations.includes(item.observationId)} onChange={(e) => setSelectedObservations((current) => e.target.checked ? [...current, item.observationId] : current.filter((id) => id !== item.observationId))} /><span><strong>{item.rawGameName} · {item.drawDate ?? "Unknown date"}</strong><small>{item.promotable ? "Eligible to stage for human review" : item.blockers.join(", ")}</small></span></label>)}
              {promotionPreview.length > 0 && <button className="primary-button" type="button" disabled={busy || selectedObservations.length === 0} onClick={() => void stageSelected()}>Stage selected for review</button>}
            </section>
          </>}
        </div>
      </div>
    </main>
  );
}
