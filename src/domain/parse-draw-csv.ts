import type {
  DataStatus,
  DrawCandidate,
  DrawOrderStatus,
  ValidationIssue,
} from "../shared/draw-types";
import { GAME_RULES } from "./game-rules";
import { validateDrawCandidate } from "./validate-draw";

export interface ImportContext {
  operatorId: string;
  sourceId: string;
  acquiredAt: string;
  dataStatus: DataStatus;
}

export interface ParsedImportRow {
  row: number;
  candidate: DrawCandidate | null;
  issues: ValidationIssue[];
}

export interface ParsedImport {
  rows: ParsedImportRow[];
  validRows: number;
  invalidRows: number;
}

function withRow(issue: ValidationIssue, row: number): ValidationIssue {
  return { ...issue, row };
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }

  row.push(field);
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  return rows;
}

function nullable(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

function parseInteger(
  raw: string | undefined,
  field: string,
  row: number,
  issues: ValidationIssue[],
): number | null {
  const value = raw?.trim() ?? "";
  if (value === "") return null;
  if (!/^-?\d+$/.test(value)) {
    issues.push({
      row,
      code: "INVALID_NUMBER",
      field,
      message: `${field} must be an integer.`,
    });
    return Number.NaN;
  }
  return Number(value);
}

function parseNumberColumns(
  record: Record<string, string>,
  prefix: "winning" | "machine",
  row: number,
  issues: ValidationIssue[],
): number[] | null {
  const rawValues = [1, 2, 3, 4, 5].map((position) => record[`${prefix}_${position}`] ?? "");
  if (prefix === "machine" && rawValues.every((value) => value.trim() === "")) return null;

  const values: number[] = [];
  rawValues.forEach((raw, index) => {
    const parsed = parseInteger(raw, `${prefix}Numbers[${index}]`, row, issues);
    if (parsed !== null) values.push(parsed);
  });
  return values;
}

function parseOrderStatus(
  raw: string | undefined,
  row: number,
  issues: ValidationIssue[],
): DrawOrderStatus {
  const value = raw?.trim() ?? "";
  if (value === "" || value === "unknown") return "unknown";
  if (value === "confirmed") return "confirmed";
  issues.push({
    row,
    code: "INVALID_ORDER_STATUS",
    field: "order_status",
    message: "order_status must be confirmed, unknown, or blank.",
  });
  return "unknown";
}

function validateRowDataStatus(
  raw: string | undefined,
  context: ImportContext,
  row: number,
  issues: ValidationIssue[],
): void {
  const value = raw?.trim() ?? "";
  if (value === "") return;
  if (value !== "trusted" && value !== "synthetic") {
    issues.push({
      row,
      code: "INVALID_DATA_STATUS",
      field: "data_status",
      message: "data_status must be trusted, synthetic, or blank.",
    });
    return;
  }
  if (value !== context.dataStatus) {
    issues.push({
      row,
      code: "DATA_STATUS_MISMATCH",
      field: "data_status",
      message: `Row data_status ${value} cannot override batch status ${context.dataStatus}.`,
    });
  }
}

export function parseDrawCsv(csvText: string, context: ImportContext): ParsedImport {
  const rows = parseCsvRows(csvText);
  if (rows.length === 0) return { rows: [], validRows: 0, invalidRows: 0 };

  const headers = rows[0].map((header) => header.trim());
  const parsedRows: ParsedImportRow[] = [];

  rows.slice(1).forEach((cells, zeroBasedRow) => {
    const rowNumber = zeroBasedRow + 2;
    const record = Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ""]));
    const issues: ValidationIssue[] = [];

    validateRowDataStatus(record.data_status, context, rowNumber, issues);

    const gameSlug = record.game_slug?.trim() ?? "";
    const rules = GAME_RULES[gameSlug];
    if (!rules) {
      issues.push({
        row: rowNumber,
        code: "UNKNOWN_GAME",
        field: "game_slug",
        message: `Unknown or unresolved game slug: ${gameSlug || "(blank)"}.`,
      });
      parsedRows.push({ row: rowNumber, candidate: null, issues });
      return;
    }

    const winningNumbers = parseNumberColumns(record, "winning", rowNumber, issues) ?? [];
    const machineNumbers = parseNumberColumns(record, "machine", rowNumber, issues);
    const candidate: DrawCandidate = {
      operatorId: context.operatorId,
      gameId: rules.id,
      gameSlug: rules.slug,
      sourceId: context.sourceId,
      sourceEventId: nullable(record.source_event_id),
      eventKey: nullable(record.event_key) ?? "main",
      drawDate: record.draw_date?.trim() ?? "",
      drawTime: nullable(record.draw_time),
      winningNumbers,
      machineNumbers,
      orderStatus: parseOrderStatus(record.order_status, rowNumber, issues),
      sourcePublishedAt: nullable(record.source_published_at),
      acquiredAt: context.acquiredAt,
      evidenceRef: nullable(record.evidence_ref),
      dataStatus: context.dataStatus,
    };

    issues.push(...validateDrawCandidate(candidate, rules).map((item) => withRow(item, rowNumber)));
    parsedRows.push({ row: rowNumber, candidate, issues });
  });

  const validRows = parsedRows.filter((row) => row.issues.length === 0).length;
  return {
    rows: parsedRows,
    validRows,
    invalidRows: parsedRows.length - validRows,
  };
}
