import { describe, expect, it } from "vitest";
import { buildSourceCandidateBootstrapSql } from "../../scripts/bootstrap-source-candidate";

describe("source candidate bootstrap", () => {
  it("is idempotent and leaves the candidate pending", () => {
    const sql = buildSourceCandidateBootstrapSql();
    const compact = sql.replace(/\s+/g, " ").toLowerCase();
    expect(compact).toContain("insert or ignore into operators");
    expect(compact).toContain("insert or ignore into sources");
    expect(compact).toContain("'source-nla-590-candidate'");
    expect(compact).toContain("'pending'");
    expect(compact).not.toContain("'approved'");
    expect(compact).not.toContain("'trusted'");
  });

  it("seeds the seven canonical games before source mappings on a clean database", () => {
    const compact = buildSourceCandidateBootstrapSql().replace(/\s+/g, " ").toLowerCase();
    expect(compact).toContain("insert or ignore into games");
    expect(compact.indexOf("insert or ignore into games")).toBeLessThan(compact.indexOf("insert or ignore into source_game_mappings"));
  });

  it("registers a disabled connector and never grants permissions", () => {
    const compact = buildSourceCandidateBootstrapSql().replace(/\s+/g, " ").toLowerCase();
    expect(compact).toContain("insert or ignore into source_connectors");
    expect(compact).toContain("'nla-590-results'");
    expect(compact).toContain("https://www.590mobile.com.gh/gameplay.php");
    expect(compact).toContain("enabled");
    expect(compact).not.toContain("'granted'");
  });

  it("maps exactly the seven supported source game names", () => {
    const sql = buildSourceCandidateBootstrapSql();
    for (const [raw, gameId] of [
      ["Monday Special", "game-monday-special"],
      ["Lucky Tuesday", "game-lucky-tuesday"],
      ["Midweek", "game-mid-week"],
      ["Fortune Thursday", "game-fortune-thursday"],
      ["Friday Bonanza", "game-friday-bonanza"],
      ["National Weekly", "game-national-weekly-lotto"],
      ["Sunday Aseda", "game-sunday-aseda"],
    ]) {
      expect(sql).toContain(`'${raw}'`);
      expect(sql).toContain(`'${gameId}'`);
    }
    expect(sql).not.toContain("Noon Rush");
  });
});
