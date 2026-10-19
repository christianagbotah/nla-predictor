import type {
  AdapterContext,
  AdapterDiagnostic,
  AdapterObservation,
  AdapterResult,
  SourceAdapter,
} from "./source-adapter";

export interface Nla590ResultsAdapterOptions {
  endpoint: string;
  fetcher?: typeof fetch;
}

export class SourceAdapterError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly httpStatus: number | null = null,
    readonly schemaFingerprint: string | null = null,
  ) {
    super(message);
    this.name = "SourceAdapterError";
  }
}

const CANONICAL_GAME_MAP: Record<string, string> = {
  "Monday Special": "game-monday-special",
  "Lucky Tuesday": "game-lucky-tuesday",
  "Midweek": "game-mid-week",
  "Fortune Thursday": "game-fortune-thursday",
  "Friday Bonanza": "game-friday-bonanza",
  "National Weekly": "game-national-weekly-lotto",
  "Sunday Aseda": "game-sunday-aseda",
};

const NOON_RUSH_NAMES = new Set([
  "Monday Noon Rush",
  "Tuesday Noon Rush",
  "Wednesday Noon Rush",
  "Thursday Noon Rush",
  "Friday Noon Rush",
  "Saturday Noon Rush",
]);

function valueType(value: unknown): string {
  if (value === undefined) return "missing";
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function requiredShape(payload: unknown): string {
  const root = payload as { draws?: unknown } | null;
  const draws = root && typeof root === "object" ? root.draws : undefined;
  const first = Array.isArray(draws) ? draws[0] as Record<string, unknown> | undefined : undefined;
  const winning = first && typeof first.winningNumbers === "object" && first.winningNumbers !== null
    ? first.winningNumbers as Record<string, unknown>
    : undefined;
  return [
    `root:${valueType(payload)}`,
    `draws:${valueType(draws)}`,
    `draw.id:${valueType(first?.id)}`,
    `draw.drawType:${valueType(first?.drawType)}`,
    `draw.winningNumbers:${valueType(first?.winningNumbers)}`,
    `draw.winningNumbers.original:${valueType(winning?.original)}`,
    `draw.resultDate:${valueType(first?.resultDate)}`,
  ].join("|");
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function rowDiagnostic(row: number, code: string, message: string): AdapterDiagnostic {
  return { row, code, message };
}

function parseWinningNumbers(value: unknown, row: number): { values: number[]; diagnostics: AdapterDiagnostic[] } {
  if (typeof value !== "string") {
    return { values: [], diagnostics: [rowDiagnostic(row, "WINNING_NUMBERS_MISSING", "Winning numbers were not supplied as text.")] };
  }
  const parts = value.split(",").map((part) => part.trim());
  const diagnostics: AdapterDiagnostic[] = [];
  if (parts.length !== 5) diagnostics.push(rowDiagnostic(row, "WINNING_COUNT", "Exactly five winning numbers are required."));
  const values = parts.map((part) => Number(part));
  if (values.some((number) => !Number.isInteger(number))) {
    diagnostics.push(rowDiagnostic(row, "WINNING_INTEGER", "Winning numbers must be integers."));
  }
  if (values.some((number) => !Number.isFinite(number) || number < 1 || number > 90)) {
    diagnostics.push(rowDiagnostic(row, "WINNING_RANGE", "Winning numbers must be in the inclusive range 1-90."));
  }
  if (new Set(values).size !== values.length) {
    diagnostics.push(rowDiagnostic(row, "WINNING_DUPLICATE", "Winning numbers must be unique."));
  }
  return { values: diagnostics.length === 0 ? values : values.filter(Number.isFinite), diagnostics };
}

function mapGame(rawName: string): { mappedGameId: string | null; state: "resolved" | "excluded" | "unresolved" } {
  const mappedGameId = CANONICAL_GAME_MAP[rawName];
  if (mappedGameId) return { mappedGameId, state: "resolved" };
  if (NOON_RUSH_NAMES.has(rawName)) return { mappedGameId: null, state: "excluded" };
  return { mappedGameId: null, state: "unresolved" };
}

function normalizeRow(value: unknown, index: number): AdapterObservation {
  const row = index + 1;
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const diagnostics: AdapterDiagnostic[] = [];
  const sourceEventId = typeof raw.id === "string" || typeof raw.id === "number" ? String(raw.id) : null;
  if (!sourceEventId) diagnostics.push(rowDiagnostic(row, "SOURCE_EVENT_ID", "Source event ID is missing or invalid."));

  const rawGameName = typeof raw.drawType === "string" ? raw.drawType.trim() : "";
  if (!rawGameName) diagnostics.push(rowDiagnostic(row, "DRAW_TYPE", "Draw type is missing or invalid."));
  const mapping = mapGame(rawGameName);

  const winningRecord = raw.winningNumbers && typeof raw.winningNumbers === "object"
    ? raw.winningNumbers as Record<string, unknown>
    : null;
  const parsedNumbers = parseWinningNumbers(winningRecord?.original, row);
  diagnostics.push(...parsedNumbers.diagnostics);

  const rawTimestamp = typeof raw.resultDate === "string" ? raw.resultDate : null;
  const dateMatch = rawTimestamp?.match(/^(\d{4}-\d{2}-\d{2})(?:\s|T|$)/);
  const observedDate = dateMatch?.[1] ?? null;
  if (!observedDate) diagnostics.push(rowDiagnostic(row, "RESULT_DATE", "Result timestamp does not contain an unambiguous YYYY-MM-DD date."));

  return {
    row,
    sourceEventId,
    rawGameName,
    mappedGameId: mapping.mappedGameId,
    rawTimestamp,
    observedDate,
    winningNumbers: parsedNumbers.values,
    machineNumbers: null,
    normalizationState: diagnostics.length > 0 ? "invalid" : mapping.state,
    diagnostics,
  };
}

export class Nla590ResultsAdapter implements SourceAdapter {
  readonly adapterKey = "nla-590-results";
  readonly adapterVersion = "1";
  private readonly fetcher: typeof fetch;

  constructor(private readonly options: Nla590ResultsAdapterOptions) {
    this.fetcher = options.fetcher ?? fetch;
  }

  probe(context: AdapterContext): Promise<AdapterResult> {
    return this.fetchAndNormalize(context);
  }

  acquire(context: AdapterContext): Promise<AdapterResult> {
    return this.fetchAndNormalize(context);
  }

  private async fetchAndNormalize(context: AdapterContext): Promise<AdapterResult> {
    const controller = new AbortController();
    let timedOut = false;
    const timeoutMs = context.timeoutMs ?? 8_000;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onAbort = () => controller.abort();
    if (context.signal) {
      if (context.signal.aborted) controller.abort();
      else context.signal.addEventListener("abort", onAbort, { once: true });
    }

    let response: Response;
    try {
      response = await this.fetcher(this.options.endpoint, {
        method: "POST",
        headers: { "content-type": "application/json", "accept": "application/json" },
        body: JSON.stringify({ action: "getActiveResults" }),
        signal: controller.signal,
      });
    } catch {
      if (timedOut) throw new SourceAdapterError("SOURCE_TIMEOUT", "Source request timed out.");
      if (controller.signal.aborted) throw new SourceAdapterError("SOURCE_ABORTED", "Source request was aborted.");
      throw new SourceAdapterError("SOURCE_TRANSPORT_ERROR", "Source request could not be completed.");
    } finally {
      clearTimeout(timeout);
      context.signal?.removeEventListener("abort", onAbort);
    }

    if (!response.ok) {
      throw new SourceAdapterError("SOURCE_HTTP_ERROR", `Source returned HTTP ${response.status}.`, response.status);
    }

    const rawText = await response.text();
    let payload: unknown;
    try {
      payload = JSON.parse(rawText) as unknown;
    } catch {
      throw new SourceAdapterError("SOURCE_INVALID_JSON", "Source returned invalid JSON.", response.status);
    }

    const schemaFingerprint = await sha256Hex(requiredShape(payload));
    const draws = payload && typeof payload === "object" ? (payload as { draws?: unknown }).draws : undefined;
    if (!Array.isArray(draws)) {
      throw new SourceAdapterError("SOURCE_SCHEMA_ERROR", "Source payload does not contain a draws array.", response.status, schemaFingerprint);
    }

    const observations = draws.map(normalizeRow);
    const diagnostics = observations.flatMap((observation) => observation.diagnostics);
    return {
      adapterKey: this.adapterKey,
      adapterVersion: this.adapterVersion,
      schemaFingerprint,
      observations,
      diagnostics,
      rawText,
      mediaType: response.headers.get("content-type"),
      httpStatus: response.status,
    };
  }
}
