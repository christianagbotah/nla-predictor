// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminImportPage } from "../../src/client/pages/admin-import-page";
import { AdminLoginPage } from "../../src/client/pages/admin-login-page";
import type { AdminApi } from "../../src/client/admin-api";


afterEach(cleanup);

function adminApi(overrides: Partial<AdminApi> = {}): AdminApi {
  return {
    async login() { return true; },
    async logout() {},
    async previewImport() {
      return {
        id: "batch-1",
        sourceId: "source-sample",
        dataStatus: "synthetic",
        validRows: 1,
        invalidRows: 1,
        createdAt: "2026-10-19T12:00:00Z",
        rows: [
          {
            row: 2,
            candidate: {
              operatorId: "nla",
              gameId: "game-monday-special",
              gameSlug: "monday-special",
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
            },
            issues: [],
          },
          {
            row: 3,
            candidate: null,
            issues: [{ row: 3, code: "UNKNOWN_GAME", field: "game_slug", message: "Unknown game." }],
          },
        ],
      };
    },
    async commitImport() { return { staged: 1, duplicates: 0, conflicts: 0, invalidSkipped: 1 }; },
    async listReviews() { return []; },
    async publishRevision() { throw new Error("not used"); },
    async rejectRevision() { throw new Error("not used"); },
    async getHistory() { return []; },
    async listSources() { return []; },
    async getSource() { throw new Error("not used"); },
    async probeSource() { throw new Error("not used"); },
    async acquireSource() { throw new Error("not used"); },
    async appendPermission() { throw new Error("not used"); },
    async updateSourceMapping() { throw new Error("not used"); },
    async getPromotionPreview() { return []; },
    async promoteObservations() { throw new Error("not used"); },
    ...overrides,
  };
}

describe("admin import experience", () => {
  it("exchanges a preview token through the server API without displaying it afterward", async () => {
    const login = vi.fn(async () => true);
    const onAuthenticated = vi.fn();
    render(<AdminLoginPage api={adminApi({ login })} onAuthenticated={onAuthenticated} />);

    fireEvent.change(screen.getByLabelText("Preview token"), { target: { value: "private-token" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(login).toHaveBeenCalledWith("private-token"));
    await waitFor(() => expect(onAuthenticated).toHaveBeenCalled());
    expect(screen.queryByDisplayValue("private-token")).not.toBeInTheDocument();
  });

  it("previews a CSV, accepts genuinely missing machine data and shows row-level validation errors", async () => {
    const previewImport = vi.fn(adminApi().previewImport);
    render(<AdminImportPage api={adminApi({ previewImport })} />);

    fireEvent.change(screen.getByLabelText("Source ID"), { target: { value: "source-sample" } });
    fireEvent.change(screen.getByLabelText("Data status"), { target: { value: "synthetic" } });
    const file = new File(["game_slug,draw_date\nmonday-special,2026-10-19\n"], "draws.csv", { type: "text/csv" });
    fireEvent.change(screen.getByLabelText("CSV file"), { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "Preview import" }));

    await screen.findByText("1 valid row");
    expect(screen.getByText("1 invalid row")).toBeInTheDocument();
    expect(screen.getByText("Machine numbers: Not supplied")).toBeInTheDocument();
    expect(screen.getByText(/Row 3 · UNKNOWN_GAME/)).toBeInTheDocument();
    expect(previewImport).toHaveBeenCalledWith(expect.objectContaining({ sourceId: "source-sample", dataStatus: "synthetic" }));
  });

  it("requires an explicit commit after preview and reports staged/conflict counts", async () => {
    const commitImport = vi.fn(async () => ({ staged: 1, duplicates: 0, conflicts: 2, invalidSkipped: 0 }));
    render(<AdminImportPage api={adminApi({ commitImport })} />);

    fireEvent.change(screen.getByLabelText("Source ID"), { target: { value: "source-sample" } });
    const file = new File(["game_slug,draw_date\n"], "draws.csv", { type: "text/csv" });
    fireEvent.change(screen.getByLabelText("CSV file"), { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "Preview import" }));
    await screen.findByRole("button", { name: "Commit reviewed rows" });

    expect(commitImport).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Commit reviewed rows" }));
    await waitFor(() => expect(commitImport).toHaveBeenCalledWith("batch-1"));
    expect(await screen.findByText("1 staged · 2 conflicts · 0 duplicates")).toBeInTheDocument();
  });
});
