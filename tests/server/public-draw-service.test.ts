import { describe, expect, it } from "vitest";
import type {
  DrawRepository,
  DrawSearchFilters,
  Paged,
  PublishedDraw,
} from "../../src/server/repositories/draw-repository";
import { PublicDrawService } from "../../src/server/services/public-draw-service";

function draw(overrides: Partial<PublishedDraw> = {}): PublishedDraw {
  return {
    drawId: "draw-1",
    revisionId: "rev-1",
    revisionNumber: 1,
    gameSlug: "monday-special",
    gameName: "Monday Special",
    drawDate: "2026-10-19",
    drawTime: null,
    winningNumbers: [7, 18, 29, 44, 83],
    machineNumbers: null,
    orderStatus: "confirmed",
    dataStatus: "synthetic",
    verificationState: "published",
    source: {
      id: "source-sample",
      name: "Synthetic fixture",
      baseUrl: null,
      evidenceRef: null,
      sourceEventId: "sample-001",
      sourcePublishedAt: null,
      acquiredAt: "2026-10-19T12:00:00Z",
    },
    publishedAt: "2026-10-19T12:05:00Z",
    ...overrides,
  };
}

function repository(options: {
  latest?: PublishedDraw | null;
  items?: PublishedDraw[];
  detail?: PublishedDraw | null;
} = {}): DrawRepository {
  const items = options.items ?? [];
  return {
    async getLatestPublished() {
      return options.latest ?? null;
    },
    async searchPublished(): Promise<Paged<PublishedDraw>> {
      return { items, page: 1, pageSize: 25, total: items.length };
    },
    async getPublishedDetail() {
      return options.detail ?? null;
    },
  };
}

describe("PublicDrawService", () => {
  it("refuses a non-published latest revision even if a repository returns one", async () => {
    const service = new PublicDrawService(repository({ latest: draw({ verificationState: "pending" }) }));
    await expect(service.latest()).resolves.toBeNull();
  });

  it("filters pending, rejected and superseded revisions from search results", async () => {
    const service = new PublicDrawService(
      repository({
        items: [
          draw({ drawId: "published" }),
          draw({ drawId: "pending", verificationState: "pending" }),
          draw({ drawId: "rejected", verificationState: "rejected" }),
          draw({ drawId: "superseded", verificationState: "superseded" }),
        ],
      }),
    );

    const result = await service.search({ page: 1, pageSize: 25 });
    expect(result.items.map((item) => item.drawId)).toEqual(["published"]);
    expect(result.total).toBe(1);
  });

  it("does not treat missing machine data as a machine-number match", async () => {
    const machineMissing = draw({ drawId: "missing", winningNumbers: [17, 18, 29, 44, 83], machineNumbers: null });
    const actualMachineMatch = draw({ drawId: "match", machineNumbers: [2, 17, 33, 50, 78] });
    const service = new PublicDrawService(repository({ items: [machineMissing, actualMachineMatch] }));
    const filters: DrawSearchFilters = { number: 17, numberField: "machine", page: 1, pageSize: 25 };

    const result = await service.search(filters);
    expect(result.items.map((item) => item.drawId)).toEqual(["match"]);
  });

  it("keeps synthetic status and nullable machines intact", async () => {
    const service = new PublicDrawService(repository({ latest: draw() }));
    const result = await service.latest();

    expect(result?.dataStatus).toBe("synthetic");
    expect(result?.machineNumbers).toBeNull();
  });

  it("refuses non-published detail revisions", async () => {
    const service = new PublicDrawService(repository({ detail: draw({ verificationState: "rejected" }) }));
    await expect(service.detail("draw-1")).resolves.toBeNull();
  });
});
