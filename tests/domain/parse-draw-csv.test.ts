import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseDrawCsv } from "../../src/domain/parse-draw-csv";

const context = {
  operatorId: "nla",
  sourceId: "source-sample",
  acquiredAt: "2026-10-19T12:00:00Z",
  dataStatus: "synthetic" as const,
};

function fixture(name: string): string {
  return readFileSync(resolve(`fixtures/import/${name}`), "utf8");
}

describe("parseDrawCsv", () => {
  it("preserves original winning order and keeps completely blank machines as null", () => {
    const parsed = parseDrawCsv(fixture("valid-without-machines.csv"), context);
    const row = parsed.rows[0];

    expect(row.issues).toEqual([]);
    expect(row.candidate?.winningNumbers).toEqual([7, 18, 29, 44, 83]);
    expect(row.candidate?.machineNumbers).toBeNull();
  });

  it("keeps unavailable timestamps and evidence nullable instead of fabricating values", () => {
    const parsed = parseDrawCsv(fixture("valid-without-machines.csv"), context);
    const candidate = parsed.rows[0].candidate;

    expect(candidate?.drawTime).toBeNull();
    expect(candidate?.sourcePublishedAt).toBeNull();
    expect(candidate?.evidenceRef).toBeNull();
    expect(candidate?.acquiredAt).toBe(context.acquiredAt);
  });

  it("reports row-level validation issues for bad date, range, duplicates and a partial machine set", () => {
    const parsed = parseDrawCsv(fixture("invalid-rows.csv"), context);

    expect(parsed.rows[0].issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ row: 2, code: "DATE_WEEKDAY_MISMATCH" })]),
    );
    expect(parsed.rows[1].issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ row: 3, code: "DUPLICATE_WINNING" }),
        expect.objectContaining({ row: 3, code: "NUMBER_RANGE" }),
        expect.objectContaining({ row: 3, code: "MACHINE_COUNT" }),
      ]),
    );
  });

  it("does not silently map unresolved game aliases or unknown data-status claims", () => {
    const parsed = parseDrawCsv(fixture("invalid-rows.csv"), context);
    const issues = parsed.rows[2].issues;

    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ row: 4, code: "UNKNOWN_GAME" }),
        expect.objectContaining({ row: 4, code: "INVALID_DATA_STATUS" }),
      ]),
    );
    expect(parsed.rows[2].candidate).toBeNull();
  });

  it("does not let a row override the batch data-status selected by the importer", () => {
    const csv = fixture("valid-without-machines.csv").replace(",synthetic\n", ",trusted\n");
    const parsed = parseDrawCsv(csv, context);

    expect(parsed.rows[0].issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "DATA_STATUS_MISMATCH" })]),
    );
    expect(parsed.rows[0].candidate?.dataStatus).toBe("synthetic");
  });

  it("supports a quoted evidence field containing a comma", () => {
    const csv = fixture("valid-without-machines.csv").replace(",,synthetic\n", ',"sample, evidence",synthetic\n');
    const parsed = parseDrawCsv(csv, context);

    expect(parsed.rows[0].issues).toEqual([]);
    expect(parsed.rows[0].candidate?.evidenceRef).toBe("sample, evidence");
  });
});
