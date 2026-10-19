import { useState } from "react";
import type { AdminApi, ImportPreviewResponse } from "../admin-api";
import type { DataStatus } from "../../shared/draw-types";
import type { ImportCommitRecord } from "../../server/repositories/admin-store";

export interface AdminImportPageProps {
  api: AdminApi;
}

async function readFile(file: File): Promise<string> {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("CSV file could not be read."));
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.readAsText(file);
  });
}

export function AdminImportPage({ api }: AdminImportPageProps) {
  const [sourceId, setSourceId] = useState("");
  const [dataStatus, setDataStatus] = useState<DataStatus>("synthetic");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [commit, setCommit] = useState<ImportCommitRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewFile = async () => {
    if (!sourceId.trim() || !file) {
      setError("Choose a CSV file and enter its registered source ID.");
      return;
    }
    setBusy(true);
    setError(null);
    setCommit(null);
    try {
      const csvText = await readFile(file);
      setPreview(await api.previewImport({ sourceId: sourceId.trim(), dataStatus, csvText }));
    } catch (reason) {
      setPreview(null);
      setError(reason instanceof Error ? reason.message : "Import preview failed.");
    } finally {
      setBusy(false);
    }
  };

  const commitPreview = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      setCommit(await api.commitImport(preview.id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Import commit failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page page--admin" id="main-content">
      <div className="page-heading">
        <div><span className="eyebrow">Private administration</span><h1>Import draws</h1></div>
        <p>Preview and validate every row before staging it for review.</p>
      </div>

      <section className="admin-panel">
        <div className="admin-form-grid">
          <label className="field-stack">
            <span>Source ID</span>
            <input aria-label="Source ID" value={sourceId} onChange={(event) => setSourceId(event.target.value)} placeholder="source-provider-id" />
          </label>
          <label className="field-stack">
            <span>Data status</span>
            <select aria-label="Data status" value={dataStatus} onChange={(event) => setDataStatus(event.target.value as DataStatus)}>
              <option value="synthetic">Synthetic preview</option>
              <option value="trusted">Trusted source</option>
            </select>
          </label>
          <label className="field-stack admin-file-field">
            <span>CSV file</span>
            <input aria-label="CSV file" type="file" accept=".csv,text/csv" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </label>
        </div>
        <button className="primary-button" type="button" disabled={busy} onClick={() => { void previewFile(); }}>
          {busy ? "Working…" : "Preview import"}
        </button>
        {error && <p className="form-error" role="alert">{error}</p>}
      </section>

      {preview && (
        <section className="admin-panel import-preview" aria-label="Import preview">
          <div className="admin-panel__heading">
            <div><span className="eyebrow">Batch {preview.id}</span><h2>Validation preview</h2></div>
            <div className="metric-pills">
              <span>{preview.validRows} valid {preview.validRows === 1 ? "row" : "rows"}</span>
              <span>{preview.invalidRows} invalid {preview.invalidRows === 1 ? "row" : "rows"}</span>
            </div>
          </div>

          <div className="preview-rows">
            {preview.rows.map((row) => (
              <article className={`preview-row${row.issues.length ? " preview-row--invalid" : ""}`} key={row.row}>
                <strong>Row {row.row}</strong>
                {row.candidate ? (
                  <>
                    <span>{row.candidate.gameSlug} · {row.candidate.drawDate}</span>
                    <span>Winning numbers: {row.candidate.winningNumbers.join(", ")}</span>
                    <span>Machine numbers: {row.candidate.machineNumbers === null ? "Not supplied" : row.candidate.machineNumbers.join(", ")}</span>
                  </>
                ) : <span>No valid candidate was created.</span>}
                {row.issues.map((issue, index) => (
                  <span className="row-issue" key={`${row.row}-${issue.code}-${index}`}>Row {row.row} · {issue.code}: {issue.message}</span>
                ))}
              </article>
            ))}
          </div>

          <button className="primary-button" type="button" disabled={busy || commit !== null} onClick={() => { void commitPreview(); }}>
            {commit ? "Committed" : "Commit reviewed rows"}
          </button>
          {commit && (
            <p className="commit-summary" role="status">
              {commit.staged} staged · {commit.conflicts} conflicts · {commit.duplicates} duplicates
            </p>
          )}
        </section>
      )}
    </main>
  );
}
