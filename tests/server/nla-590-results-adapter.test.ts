import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { Nla590ResultsAdapter, SourceAdapterError } from "../../src/server/source-adapters/nla-590-results-adapter";

const fixture = readFileSync(resolve("fixtures/source/nla-590-results.json"), "utf8");
const malformedFixture = readFileSync(resolve("fixtures/source/nla-590-malformed.json"), "utf8");

function response(body: string, status = 200, contentType = "application/json") {
  return new Response(body, { status, headers: { "content-type": contentType } });
}

function adapterFor(body = fixture) {
  return new Nla590ResultsAdapter({
    endpoint: "https://example.test/gameplay.php",
    fetcher: async () => response(body),
  });
}

describe("Nla590ResultsAdapter", () => {
  it("maps all seven supported games, preserves source order and stringifies source event IDs", async () => {
    const result = await adapterFor().probe({});
    const resolved = result.observations.filter((item) => item.normalizationState === "resolved");
    expect(resolved).toHaveLength(7);
    expect(resolved.map((item) => [item.rawGameName, item.mappedGameId])).toEqual([
      ["Monday Special", "game-monday-special"],
      ["Lucky Tuesday", "game-lucky-tuesday"],
      ["Midweek", "game-mid-week"],
      ["Fortune Thursday", "game-fortune-thursday"],
      ["Friday Bonanza", "game-friday-bonanza"],
      ["National Weekly", "game-national-weekly-lotto"],
      ["Sunday Aseda", "game-sunday-aseda"],
    ]);
    expect(resolved[0].sourceEventId).toBe("900001");
    expect(resolved[0].winningNumbers).toEqual([7, 18, 29, 44, 83]);
    expect(resolved.every((item) => item.machineNumbers === null)).toBe(true);
  });

  it("classifies Noon Rush as excluded and unknown draw names as unresolved", async () => {
    const result = await adapterFor().acquire({});
    const noon = result.observations.find((item) => item.rawGameName === "Monday Noon Rush");
    const unknown = result.observations.find((item) => item.rawGameName === "Unmapped Demo Draw");
    expect(noon).toMatchObject({ normalizationState: "excluded", mappedGameId: null });
    expect(unknown).toMatchObject({ normalizationState: "unresolved", mappedGameId: null });
  });

  it("trims surrounding game-name whitespace only and does not fuzzy-match variants", async () => {
    const result = await adapterFor(malformedFixture).probe({});
    expect(result.observations.find((item) => item.sourceEventId === "910004")).toMatchObject({
      rawGameName: "Midweek",
      mappedGameId: "game-mid-week",
      normalizationState: "resolved",
    });
    expect(result.observations.find((item) => item.sourceEventId === "910005")).toMatchObject({
      rawGameName: "Mid Week",
      mappedGameId: null,
      normalizationState: "unresolved",
    });
  });

  it("marks bad count, range, duplicates and missing number fields invalid with row diagnostics", async () => {
    const result = await adapterFor(malformedFixture).probe({});
    for (const id of ["910001", "910002", "910003", "910006"]) {
      const observation = result.observations.find((item) => item.sourceEventId === id);
      expect(observation?.normalizationState).toBe("invalid");
      expect(observation?.diagnostics.length).toBeGreaterThan(0);
    }
    expect(result.diagnostics.length).toBeGreaterThanOrEqual(4);
  });

  it("uses a schema fingerprint based on required field types rather than record values", async () => {
    const first = await adapterFor().probe({});
    const changedValues = fixture.replace("900001", "999999").replace("7,18,29,44,83", "1,2,3,4,5");
    const second = await adapterFor(changedValues).probe({});
    expect(first.schemaFingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(second.schemaFingerprint).toBe(first.schemaFingerprint);
  });

  it("posts the observed getActiveResults action without exposing transport details to callers", async () => {
    let captured: RequestInit | undefined;
    const adapter = new Nla590ResultsAdapter({
      endpoint: "https://example.test/gameplay.php",
      fetcher: async (_url, init) => { captured = init; return response(fixture); },
    });
    await adapter.probe({});
    expect(captured?.method).toBe("POST");
    expect(String(captured?.body)).toContain("getActiveResults");
  });

  it("returns sanitized typed errors for non-2xx and invalid JSON responses", async () => {
    const httpAdapter = new Nla590ResultsAdapter({ endpoint: "https://example.test/secret?token=abc", fetcher: async () => response("secret upstream body", 503, "text/plain") });
    await expect(httpAdapter.probe({})).rejects.toMatchObject({ code: "SOURCE_HTTP_ERROR", httpStatus: 503 });
    await expect(httpAdapter.probe({})).rejects.not.toThrow(/secret upstream body|token=abc/);

    const jsonAdapter = new Nla590ResultsAdapter({ endpoint: "https://example.test/gameplay.php", fetcher: async () => response("not-json") });
    await expect(jsonAdapter.probe({})).rejects.toBeInstanceOf(SourceAdapterError);
    await expect(jsonAdapter.probe({})).rejects.toMatchObject({ code: "SOURCE_INVALID_JSON" });
  });
});
