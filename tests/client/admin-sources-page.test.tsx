// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AdminApi } from "../../src/client/admin-api";
import { AdminSourcesPage } from "../../src/client/pages/admin-sources-page";
import type { SourceDetail, SourceHealthSummary } from "../../src/shared/source-types";

afterEach(cleanup);

function summary(overrides: Partial<SourceHealthSummary> = {}): SourceHealthSummary {
  return {
    sourceId: "source-nla-590-candidate",
    sourceName: "NLA / 590Mobile results candidate",
    trustStatus: "pending",
    connector: { id: "connector-1", sourceId: "source-nla-590-candidate", adapterKey: "nla-590-results", adapterVersion: "1", endpointRef: "https://example.test/results", enabled: false },
    permissions: { retrieval: "unknown", persistence: "unknown", redistribution: "unknown", training: "unknown" },
    lastProbeAt: "2026-10-19T18:30:00Z",
    lastAcquisitionAt: null,
    coverageStart: "2026-09-16",
    coverageEnd: "2026-10-19",
    resolvedCount: 42,
    excludedCount: 12,
    unresolvedCount: 1,
    invalidCount: 2,
    correctionCandidateCount: 1,
    consecutiveFailures: 0,
    latestError: "Required source field types changed from the last retained acquisition.",
    schemaFingerprint: "schema-abc",
    schemaDrift: true,
    machineAvailability: "not_supplied",
    ...overrides,
  };
}

function detail(overrides: Partial<SourceDetail> = {}): SourceDetail {
  return {
    ...summary(),
    baseUrl: "https://example.test",
    permissionHistory: [
      { id: "p1", dimension: "retrieval", status: "requested", evidenceRef: "request:123", reviewer: "Christian", notes: "Written permission requested", createdAt: "2026-10-19T18:00:00Z" },
    ],
    mappings: [
      { id: "m1", rawGameName: "Midweek", mappingKind: "mapped", canonicalGameId: "game-mid-week", reason: "explicit", active: true },
      { id: "m2", rawGameName: "Monday Noon Rush", mappingKind: "excluded", canonicalGameId: null, reason: "outside seven-game archive", active: true },
    ],
    recentSyncRuns: [],
    recentAdminEvents: [],
    ...overrides,
  };
}

function makeApi(overrides: Partial<AdminApi> = {}) {
  const probeSource = vi.fn(async () => ({ runId: "run-probe", sourceId: "source-nla-590-candidate", mode: "probe" as const, outcome: "success" as const, observedRows: 60, resolvedRows: 42, excludedRows: 12, unresolvedRows: 4, invalidRows: 2, persistedRows: 0, correctionCandidates: 0, schemaFingerprint: "schema-abc", schemaDrift: false }));
  const acquireSource = vi.fn(async () => ({ runId: "run-acquire", sourceId: "source-nla-590-candidate", mode: "acquire" as const, outcome: "success" as const, observedRows: 60, resolvedRows: 42, excludedRows: 12, unresolvedRows: 4, invalidRows: 2, persistedRows: 60, correctionCandidates: 0, schemaFingerprint: "schema-abc", schemaDrift: false }));
  const api = {
    login: async () => true,
    logout: async () => {},
    previewImport: async () => { throw new Error("unused"); },
    commitImport: async () => { throw new Error("unused"); },
    listReviews: async () => [],
    publishRevision: async () => { throw new Error("unused"); },
    rejectRevision: async () => { throw new Error("unused"); },
    getHistory: async () => [],
    listSources: async () => [summary()],
    getSource: async () => detail(),
    probeSource,
    acquireSource,
    appendPermission: async () => ({ id: "p2", sourceId: "source-nla-590-candidate", dimension: "retrieval" as const, status: "requested" as const, evidenceRef: "request:456", reviewer: "Christian", notes: "Follow-up", createdAt: "2026-10-19T19:00:00Z" }),
    updateSourceMapping: async (_sourceId: string, rawGameName: string, input: any) => ({ id: "mapping-new", sourceId: "source-nla-590-candidate", rawGameName, ...input }),
    getPromotionPreview: async () => [],
    promoteObservations: async () => ({ staged: 0, duplicates: 0, conflicts: 0, validations: 0, items: [] }),
    ...overrides,
  } as AdminApi;
  return { api, probeSource, acquireSource };
}

describe("AdminSourcesPage", () => {
  it("renders source health, four independent permission dimensions and explicit machine availability", async () => {
    const { api } = makeApi();
    render(<AdminSourcesPage api={api} />);

    expect(await screen.findByRole("heading", { name: /source health/i })).toBeInTheDocument();
    const grid = await screen.findByLabelText(/permission status/i);
    for (const label of ["Retrieval", "Persistence", "Redistribution", "Training"]) {
      expect(within(grid).getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByText(/machine numbers/i).parentElement).toHaveTextContent(/not supplied/i);
    expect(screen.getByText(/connector state/i).parentElement).toHaveTextContent(/disabled/i);
    expect(screen.getByText(/schema drift detected/i)).toBeInTheDocument();
    expect(screen.getByText(/1 correction candidate/i)).toBeInTheDocument();
  });

  it("keeps acquisition disabled until retrieval and persistence are granted while probe remains available", async () => {
    const { api, probeSource, acquireSource } = makeApi();
    render(<AdminSourcesPage api={api} />);
    const probe = await screen.findByRole("button", { name: /run transient probe/i });
    const acquire = screen.getByRole("button", { name: /acquire results/i });
    expect(probe).toBeEnabled();
    expect(acquire).toBeDisabled();
    fireEvent.click(probe);
    await waitFor(() => expect(probeSource).toHaveBeenCalledWith("source-nla-590-candidate"));
    expect(acquireSource).not.toHaveBeenCalled();
  });

  it("uses native buttons for source selection, probe and permission history so keyboard users are not given mouse-only controls", async () => {
    const second = summary({ sourceId: "source-two", sourceName: "Second source" });
    const { api } = makeApi({ listSources: async () => [summary(), second], getSource: async (id) => id === "source-two" ? detail({ sourceId: "source-two", sourceName: "Second source" }) : detail() });
    render(<AdminSourcesPage api={api} />);
    const sourceButton = await screen.findByRole("button", { name: /second source/i });
    expect(sourceButton.tagName).toBe("BUTTON");
    sourceButton.focus();
    expect(sourceButton).toHaveFocus();
    fireEvent.click(sourceButton);
    await screen.findByRole("heading", { name: "Second source" });

    const probe = screen.getByRole("button", { name: /run transient probe/i });
    const history = screen.getByRole("button", { name: /permission history/i });
    expect(probe.tagName).toBe("BUTTON");
    expect(history.tagName).toBe("BUTTON");
    fireEvent.click(history);
    expect(await screen.findByText(/written permission requested/i)).toBeInTheDocument();
  });

  it("requires actor, evidence reference and notes before appending permission history", async () => {
    const appendPermission = vi.fn(async () => ({ id: "p2", sourceId: "source-nla-590-candidate", dimension: "retrieval" as const, status: "requested" as const, evidenceRef: "request:456", reviewer: "Christian", notes: "Follow-up", createdAt: "2026-10-19T19:00:00Z" }));
    const { api } = makeApi({ appendPermission });
    render(<AdminSourcesPage api={api} />);
    const appendButton = await screen.findByRole("button", { name: /append permission decision/i });

    fireEvent.click(appendButton);
    expect(await screen.findByRole("alert")).toHaveTextContent(/actor, evidence reference and notes/i);
    expect(appendPermission).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/permission actor/i), { target: { value: "Christian" } });
    fireEvent.change(screen.getByLabelText(/permission evidence reference/i), { target: { value: "request:456" } });
    fireEvent.change(screen.getByLabelText(/permission notes/i), { target: { value: "Follow-up" } });
    fireEvent.click(screen.getByRole("button", { name: /append permission decision/i }));
    await waitFor(() => expect(appendPermission).toHaveBeenCalled());
  });

  it("does not render raw source bodies, authorization headers or secrets from normal source detail", async () => {
    const { api } = makeApi();
    const { container } = render(<AdminSourcesPage api={api} />);
    await screen.findByRole("heading", { name: /source health/i });
    expect(container.textContent).not.toMatch(/authorization:/i);
    expect(container.textContent).not.toContain("RAW-SECRET-BODY");
  });
});
