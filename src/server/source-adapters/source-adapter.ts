import type { ObservationNormalizationState } from "../../shared/source-types";

export interface AdapterContext {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface AdapterDiagnostic {
  row: number | null;
  code: string;
  message: string;
}

export interface AdapterObservation {
  row: number;
  sourceEventId: string | null;
  rawGameName: string;
  mappedGameId: string | null;
  rawTimestamp: string | null;
  observedDate: string | null;
  winningNumbers: number[];
  machineNumbers: number[] | null;
  normalizationState: ObservationNormalizationState;
  diagnostics: AdapterDiagnostic[];
}

export interface AdapterResult {
  adapterKey: string;
  adapterVersion: string;
  schemaFingerprint: string;
  observations: AdapterObservation[];
  diagnostics: AdapterDiagnostic[];
  rawText: string;
  mediaType: string | null;
  httpStatus: number;
}

export interface SourceAdapter {
  readonly adapterKey: string;
  readonly adapterVersion: string;
  probe(context: AdapterContext): Promise<AdapterResult>;
  acquire(context: AdapterContext): Promise<AdapterResult>;
}
