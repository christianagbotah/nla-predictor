import type { DrawCandidate, ValidationIssue } from "../shared/draw-types";
import type { GameRules } from "./game-rules";

function issue(code: string, field: string, message: string): ValidationIssue {
  return { code, field, message };
}

function validIsoDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10) === value ? date : null;
}

function validateNumberSet(
  values: number[],
  kind: "winning" | "machine",
  rules: GameRules,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const countCode = kind === "winning" ? "WINNING_COUNT" : "MACHINE_COUNT";
  const duplicateCode = kind === "winning" ? "DUPLICATE_WINNING" : "DUPLICATE_MACHINE";
  const field = kind === "winning" ? "winningNumbers" : "machineNumbers";

  if (values.length !== rules.numberCount) {
    issues.push(
      issue(
        countCode,
        field,
        `${kind === "winning" ? "Winning" : "Machine"} numbers must contain exactly ${rules.numberCount} values.`,
      ),
    );
  }

  values.forEach((value, index) => {
    if (!Number.isInteger(value) || value < rules.minNumber || value > rules.maxNumber) {
      issues.push(
        issue(
          "NUMBER_RANGE",
          `${field}[${index}]`,
          `Number must be an integer between ${rules.minNumber} and ${rules.maxNumber}.`,
        ),
      );
    }
  });

  if (new Set(values).size !== values.length) {
    issues.push(issue(duplicateCode, field, `${kind === "winning" ? "Winning" : "Machine"} numbers must be unique.`));
  }

  return issues;
}

export function validateDrawCandidate(
  candidate: DrawCandidate,
  rules: GameRules,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (
    candidate.operatorId !== rules.operatorId ||
    candidate.gameId !== rules.id ||
    candidate.gameSlug !== rules.slug
  ) {
    issues.push(issue("GAME_MISMATCH", "gameSlug", "Candidate game does not match the selected game rules."));
  }

  const drawDate = validIsoDate(candidate.drawDate);
  if (!drawDate) {
    issues.push(issue("INVALID_DATE", "drawDate", "Draw date must be a valid YYYY-MM-DD date."));
  } else if (drawDate.getUTCDay() !== rules.weekday) {
    issues.push(issue("DATE_WEEKDAY_MISMATCH", "drawDate", `Draw date does not fall on the configured weekday for ${rules.name}.`));
  }

  issues.push(...validateNumberSet(candidate.winningNumbers, "winning", rules));

  if (candidate.machineNumbers !== null) {
    issues.push(...validateNumberSet(candidate.machineNumbers, "machine", rules));

    if (rules.machineOverlapRule === "disallowed") {
      const winning = new Set(candidate.winningNumbers);
      const overlap = candidate.machineNumbers.filter((value) => winning.has(value));
      if (overlap.length > 0) {
        issues.push(
          issue(
            "MACHINE_WINNING_OVERLAP",
            "machineNumbers",
            `Machine/winning overlap is disallowed for this source rule: ${[...new Set(overlap)].join(", ")}.`,
          ),
        );
      }
    }
  }

  return issues;
}
