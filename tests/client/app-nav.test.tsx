// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppNav } from "../../src/client/components/app-nav";
import { App } from "../../src/client/app";
import type { LotteryApi } from "../../src/client/api";
import type { AdminApi } from "../../src/client/admin-api";

afterEach(cleanup);

const emptyApi: LotteryApi = {
  async getGames() { return []; },
  async getLatest() { return null; },
  async searchDraws() { return { items: [], page: 1, pageSize: 25, total: 0 }; },
  async getDraw() { return null; },
};

const emptyAdminApi: AdminApi = {
  async login() { return true; },
  async logout() {},
  async previewImport() { throw new Error("not used"); },
  async commitImport() { throw new Error("not used"); },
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
};

describe("AppNav", () => {
  it("renders exactly four clearly labelled primary destinations", () => {
    render(<AppNav currentPath="/" onNavigate={() => {}} />);

    expect(screen.getAllByRole("button")).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Today" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Archive" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Analyse" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "My Book" })).toBeInTheDocument();
  });

  it("calls navigation with the destination path and marks the current tab", () => {
    const navigate = vi.fn();
    render(<AppNav currentPath="/archive" onNavigate={navigate} />);

    expect(screen.getByRole("button", { name: "Archive" })).toHaveAttribute("aria-current", "page");
    fireEvent.click(screen.getByRole("button", { name: "Analyse" }));
    expect(navigate).toHaveBeenCalledWith("/analyse");
  });

  it("routes Archive to the real published-record search screen", async () => {
    render(<App initialPath="/archive" api={emptyApi} adminApi={emptyAdminApi} />);

    expect(screen.getByRole("heading", { name: "Archive" })).toBeInTheDocument();
    expect(screen.getByText(/Archive coverage includes only reviewed, published revisions/i)).toBeInTheDocument();
  });

  it("keeps private admin access outside the four public tabs", () => {
    render(<App initialPath="/admin" api={emptyApi} adminApi={emptyAdminApi} />);

    expect(screen.getByRole("heading", { name: "Admin sign in" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Primary" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Today" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Admin" })).not.toBeInTheDocument();
  });

  it.each([
    ["/analyse", "Analyse"],
    ["/my-book", "My Book"],
  ])("shows an honest coming-soon state for %s", async (path, label) => {
    render(<App initialPath={path} api={emptyApi} adminApi={emptyAdminApi} />);

    expect(screen.getByRole("heading", { name: label })).toBeInTheDocument();
    expect(screen.getByText("Coming soon")).toBeInTheDocument();
    expect(screen.getByText(/not active in this verified-records preview/i)).toBeInTheDocument();
  });
});
