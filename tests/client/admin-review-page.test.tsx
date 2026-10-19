// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminReviewPage } from "../../src/client/pages/admin-review-page";
import type { AdminApi } from "../../src/client/admin-api";


afterEach(cleanup);

function api(overrides: Partial<AdminApi> = {}): AdminApi {
  return {
    async login() { return true; },
    async logout() {},
    async previewImport() { throw new Error("not used"); },
    async commitImport() { throw new Error("not used"); },
    async listReviews() {
      return [{
        id: "review-1",
        drawId: "draw-1",
        incomingRevisionId: "rev-new",
        publishedRevisionId: "rev-old",
        kind: "conflict",
        status: "open",
        reason: "Incoming source record disagrees with the currently published number sets.",
        createdAt: "2026-10-19T12:00:00Z",
      }];
    },
    async publishRevision() {
      return { revisionId: "rev-new", drawId: "draw-1", verificationState: "published", supersededRevisionId: "rev-old" };
    },
    async rejectRevision() {
      return { revisionId: "rev-new", drawId: "draw-1", verificationState: "rejected" };
    },
    async getHistory() {
      return [
        {
          revisionId: "rev-new",
          revisionNumber: 2,
          verificationState: "pending",
          action: "created",
          actor: "import",
          reason: "Import batch batch-1",
          createdAt: "2026-10-19T12:00:00Z",
        },
        {
          revisionId: "rev-old",
          revisionNumber: 1,
          verificationState: "published",
          action: "published",
          actor: "admin@example.test",
          reason: null,
          createdAt: "2026-10-19T11:00:00Z",
        },
      ];
    },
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

describe("AdminReviewPage", () => {
  it("shows conflicts side by side with immutable revision history before action", async () => {
    render(<AdminReviewPage api={api()} />);

    expect(await screen.findByText("Conflict review")).toBeInTheDocument();
    expect(screen.getByText("Incoming revision")).toBeInTheDocument();
    expect(screen.getByText("Currently published revision")).toBeInTheDocument();
    expect(screen.getByText("rev-new")).toBeInTheDocument();
    expect(screen.getByText("rev-old")).toBeInTheDocument();
    expect(await screen.findByText("Revision 2 · pending")).toBeInTheDocument();
    expect(screen.getByText("Revision 1 · published")).toBeInTheDocument();
  });

  it("requires an actor and explicit confirmation before publishing", async () => {
    const publishRevision = vi.fn(api().publishRevision);
    render(<AdminReviewPage api={api({ publishRevision })} />);
    await screen.findByText("Conflict review");

    fireEvent.click(screen.getByRole("button", { name: "Publish incoming revision" }));
    expect(screen.getByText("Enter the review actor before making a decision.")).toBeInTheDocument();
    expect(publishRevision).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Review actor"), { target: { value: "admin@example.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Publish incoming revision" }));
    expect(screen.getByRole("button", { name: "Confirm publish" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm publish" }));

    await waitFor(() => expect(publishRevision).toHaveBeenCalledWith("rev-new", "admin@example.test", ""));
    expect(await screen.findByText("Revision published. Previous published revision: rev-old.")).toBeInTheDocument();
  });

  it("requires a rejection reason and explicit confirmation before rejecting", async () => {
    const rejectRevision = vi.fn(api().rejectRevision);
    render(<AdminReviewPage api={api({ rejectRevision })} />);
    await screen.findByText("Conflict review");

    fireEvent.change(screen.getByLabelText("Review actor"), { target: { value: "admin@example.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Reject incoming revision" }));
    expect(screen.getByText("Enter a rejection reason before rejecting a revision.")).toBeInTheDocument();
    expect(rejectRevision).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Decision reason"), { target: { value: "Source could not be corroborated" } });
    fireEvent.click(screen.getByRole("button", { name: "Reject incoming revision" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm reject" }));

    await waitFor(() => expect(rejectRevision).toHaveBeenCalledWith("rev-new", "admin@example.test", "Source could not be corroborated"));
    expect(await screen.findByText("Revision rejected.")).toBeInTheDocument();
  });
});
