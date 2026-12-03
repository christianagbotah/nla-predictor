// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TodayPage } from "../../src/client/pages/today-page";
import type { LotteryApi } from "../../src/client/api";

afterEach(cleanup);


function draw(overrides: Record<string, unknown> = {}) {
  return {
    drawId: "draw-1",
    revisionId: "rev-1",
    revisionNumber: 1,
    gameSlug: "monday-special",
    gameName: "Monday Special",
    drawDate: "2026-10-19",
    drawTime: null,
    winningNumbers: [83, 7, 44, 18, 29],
    machineNumbers: null,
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
    displayMachineNumbers: null,
    ...overrides,
  };
}

function apiWithLatest(latest: ReturnType<typeof draw> | null): LotteryApi {
  return {
    async getGames() { return []; },
    async getLatest() { return latest as Awaited<ReturnType<LotteryApi["getLatest"]>>; },
    async searchDraws() { return { items: [], page: 1, pageSize: 25, total: 0 }; },
    async getDraw() { return null; },
  };
}

describe("TodayPage", () => {
  it("shows the latest published draw with provenance and a persistent synthetic-data warning", async () => {
    render(<TodayPage api={apiWithLatest(draw())} />);

    expect(await screen.findByRole("heading", { name: "Monday Special" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Sample data — not live NLA results");
    expect(screen.getByText("Winning numbers")).toBeInTheDocument();
    expect(screen.getByText("83")).toBeInTheDocument();
    expect(screen.getByText("Synthetic fixture")).toBeInTheDocument();
    expect(screen.getByText(/Source order confirmed/i)).toBeInTheDocument();
  });

  it("states plainly when machine numbers were not supplied", async () => {
    render(<TodayPage api={apiWithLatest(draw())} />);
    await screen.findByRole("heading", { name: "Monday Special" });

    expect(screen.getByText("Machine numbers")).toBeInTheDocument();
    expect(screen.getByText("Not supplied by this source")).toBeInTheDocument();
  });

  it("renders actual machine values when the source supplied them", async () => {
    render(<TodayPage api={apiWithLatest(draw({
      machineNumbers: [2, 11, 33, 50, 78],
      displayMachineNumbers: [2, 11, 33, 50, 78],
    }))} />);
    await screen.findByRole("heading", { name: "Monday Special" });

    expect(screen.queryByText("Not supplied by this source")).not.toBeInTheDocument();
    expect(screen.getByText("78")).toBeInTheDocument();
  });

  it("shows an honest empty state when no verified result is available", async () => {
    render(<TodayPage api={apiWithLatest(null)} />);

    await waitFor(() => {
      expect(screen.getByText("No verified result is available yet.")).toBeInTheDocument();
    });
    expect(screen.queryByText("Sample data — not live NLA results")).not.toBeInTheDocument();
  });
});
