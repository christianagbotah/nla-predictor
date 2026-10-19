import { describe, expect, it } from "vitest";
import { GAME_RULES, type GameRules } from "../../src/domain/game-rules";
import { validateDrawCandidate } from "../../src/domain/validate-draw";
import type { DrawCandidate } from "../../src/shared/draw-types";

const monday = GAME_RULES["monday-special"];

function candidate(overrides: Partial<DrawCandidate> = {}): DrawCandidate {
  return {
    operatorId: "nla",
    gameId: monday.id,
    gameSlug: monday.slug,
    sourceId: "source-sample",
    sourceEventId: "sample-001",
    eventKey: "main",
    drawDate: "2026-10-19",
    drawTime: null,
    winningNumbers: [7, 18, 29, 44, 83],
    machineNumbers: null,
    orderStatus: "confirmed",
    sourcePublishedAt: null,
    acquiredAt: "2026-10-19T12:00:00Z",
    evidenceRef: null,
    dataStatus: "synthetic",
    ...overrides,
  };
}

describe("validateDrawCandidate", () => {
  it("accepts a valid 5/90 draw when machine numbers were not supplied", () => {
    const input = candidate();
    const issues = validateDrawCandidate(input, monday);

    expect(issues).toEqual([]);
    expect(input.machineNumbers).toBeNull();
  });

  it.each([0, 91])("rejects winning number %s outside 1-90", (value) => {
    const issues = validateDrawCandidate(
      candidate({ winningNumbers: [value, 18, 29, 44, 83] }),
      monday,
    );

    expect(issues.some((issue) => issue.code === "NUMBER_RANGE" && issue.field === "winningNumbers[0]")).toBe(true);
  });

  it("rejects duplicate winning values", () => {
    const issues = validateDrawCandidate(
      candidate({ winningNumbers: [7, 7, 29, 44, 83] }),
      monday,
    );

    expect(issues.some((issue) => issue.code === "DUPLICATE_WINNING")).toBe(true);
  });

  it("rejects duplicate machine values when a machine set is present", () => {
    const issues = validateDrawCandidate(
      candidate({ machineNumbers: [2, 11, 11, 50, 78] }),
      monday,
    );

    expect(issues.some((issue) => issue.code === "DUPLICATE_MACHINE")).toBe(true);
  });

  it("rejects wrong winning and machine counts", () => {
    const winningIssues = validateDrawCandidate(
      candidate({ winningNumbers: [7, 18, 29, 44] }),
      monday,
    );
    const machineIssues = validateDrawCandidate(
      candidate({ machineNumbers: [2, 11, 50, 78] }),
      monday,
    );

    expect(winningIssues.some((issue) => issue.code === "WINNING_COUNT")).toBe(true);
    expect(machineIssues.some((issue) => issue.code === "MACHINE_COUNT")).toBe(true);
  });

  it("rejects a draw date that does not match the configured game weekday", () => {
    const issues = validateDrawCandidate(candidate({ drawDate: "2026-10-20" }), monday);
    expect(issues.some((issue) => issue.code === "DATE_WEEKDAY_MISMATCH")).toBe(true);
  });

  it("rejects a candidate claiming a different game than the selected rules", () => {
    const issues = validateDrawCandidate(
      candidate({ gameSlug: "lucky-tuesday", gameId: "game-lucky-tuesday" }),
      monday,
    );
    expect(issues.some((issue) => issue.code === "GAME_MISMATCH")).toBe(true);
  });

  it("does not register unresolved Sunday Special or Sunday Bonanza aliases", () => {
    expect(GAME_RULES["sunday-special"]).toBeUndefined();
    expect(GAME_RULES["sunday-bonanza"]).toBeUndefined();
  });

  it("enforces machine/winning overlap only when the source-aware rule disallows it", () => {
    const disallowOverlap: GameRules = { ...monday, machineOverlapRule: "disallowed" };
    const issues = validateDrawCandidate(
      candidate({ machineNumbers: [2, 7, 33, 50, 78] }),
      disallowOverlap,
    );

    expect(issues.some((issue) => issue.code === "MACHINE_WINNING_OVERLAP")).toBe(true);
    expect(validateDrawCandidate(candidate({ machineNumbers: [2, 7, 33, 50, 78] }), monday))
      .not.toContainEqual(expect.objectContaining({ code: "MACHINE_WINNING_OVERLAP" }));
  });
});
