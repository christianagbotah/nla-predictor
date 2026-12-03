// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ArchivePage } from "../../src/client/pages/archive-page";
import type { ClientDraw, LotteryApi } from "../../src/client/api";


afterEach(cleanup);

function sampleDraw(overrides: Partial<ClientDraw> = {}): ClientDraw {
  return {
    drawId: "draw-1",
    revisionId: "rev-1",
    revisionNumber: 1,
    gameSlug: "monday-special",
    gameName: "Monday Special",
    drawDate: "2026-10-19",
    drawTime: null,
    winningNumbers: [83, 7, 44, 18, 29],
    machineNumbers: [78, 2, 50, 11, 33],
    orderStatus: "confirmed",
    dataStatus: "synthetic",
    verificationState: "published",
    source: {
      id: "source-sample",
      name: "Synthetic fixture",
      baseUrl: null,
      evidenceRef: "fixture://sample",
      sourceEventId: "sample-001",
      sourcePublishedAt: null,
      acquiredAt: "2026-10-19T12:00:00Z",
    },
    publishedAt: "2026-10-19T12:05:00Z",
    numberView: "source",
    displayWinningNumbers: [83, 7, 44, 18, 29],
    displayMachineNumbers: [78, 2, 50, 11, 33],
    ...overrides,
  };
}

function api(items: ClientDraw[], capture = vi.fn()): LotteryApi {
  return {
    async getGames() {
      return [
        { id: "game-monday-special", slug: "monday-special", name: "Monday Special", weekday: 1, numberCount: 5, maxNumber: 90 },
        { id: "game-lucky-tuesday", slug: "lucky-tuesday", name: "Lucky Tuesday", weekday: 2, numberCount: 5, maxNumber: 90 },
      ];
    },
    async getLatest() { return null; },
    async searchDraws(filters) {
      capture(filters);
      return { items, page: 1, pageSize: 25, total: items.length };
    },
    async getDraw(drawId) { return items.find((item) => item.drawId === drawId) ?? null; },
  };
}

describe("ArchivePage", () => {
  it("searches published records by game, date range, number and number field", async () => {
    const capture = vi.fn();
    render(<ArchivePage api={api([sampleDraw()], capture)} />);
    await screen.findByRole("option", { name: "Monday Special" });

    fireEvent.change(screen.getByLabelText("Game"), { target: { value: "monday-special" } });
    fireEvent.change(screen.getByLabelText("From date"), { target: { value: "2026-10-01" } });
    fireEvent.change(screen.getByLabelText("To date"), { target: { value: "2026-10-31" } });
    fireEvent.change(screen.getByLabelText("Number"), { target: { value: "17" } });
    fireEvent.change(screen.getByLabelText("Search in"), { target: { value: "machine" } });
    fireEvent.click(screen.getByRole("button", { name: "Search archive" }));

    await waitFor(() => expect(capture).toHaveBeenLastCalledWith(expect.objectContaining({
      gameSlug: "monday-special",
      from: "2026-10-01",
      to: "2026-10-31",
      number: 17,
      numberField: "machine",
    })));
  });

  it("preserves source order by default and offers a separately labelled sorted view", async () => {
    render(<ArchivePage api={api([sampleDraw()])} />);
    await screen.findByRole("heading", { name: "Monday Special" });

    expect(screen.getByLabelText("Winning numbers for Monday Special")).toHaveTextContent("837441829");
    fireEvent.click(screen.getByRole("button", { name: "Sorted view" }));
    expect(screen.getByLabelText("Winning numbers for Monday Special")).toHaveTextContent("718294483");
    expect(screen.getByText("Sorted for viewing only — source order is preserved in the record.")).toBeInTheDocument();
  });

  it("keeps provenance and the synthetic warning visible on archive results", async () => {
    render(<ArchivePage api={api([sampleDraw()])} />);
    await screen.findByRole("heading", { name: "Monday Special" });

    expect(screen.getByRole("status")).toHaveTextContent("Sample data — not live NLA results");
    expect(screen.getByText("Synthetic fixture")).toBeInTheDocument();
    expect(screen.getByText(/Published revision 1/)).toBeInTheDocument();
  });

  it("states the archive coverage limitation and shows an honest empty search", async () => {
    render(<ArchivePage api={api([])} />);
    await screen.findByText("No published draws matched these filters.");

    expect(screen.getByText(/Archive coverage includes only reviewed, published revisions/i)).toBeInTheDocument();
    expect(screen.getByText(/missing dates can represent source or verification gaps/i)).toBeInTheDocument();
  });
});
