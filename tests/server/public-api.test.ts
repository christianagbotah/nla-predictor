import { describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app";
import type {
  DrawRepository,
  DrawSearchFilters,
  Paged,
  PublishedDraw,
} from "../../src/server/repositories/draw-repository";

function draw(overrides: Partial<PublishedDraw> = {}): PublishedDraw {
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
      evidenceRef: "fixture://sample-001",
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
  captureFilters?: (filters: DrawSearchFilters) => void;
} = {}): DrawRepository {
  const items = options.items ?? [];
  return {
    async getLatestPublished() {
      return options.latest ?? null;
    },
    async searchPublished(filters): Promise<Paged<PublishedDraw>> {
      options.captureFilters?.(filters);
      return { items, page: filters.page, pageSize: filters.pageSize, total: items.length };
    },
    async getPublishedDetail() {
      return options.detail ?? null;
    },
  };
}

describe("public draw API", () => {
  it("returns latest published result with provenance, synthetic status and nullable machines", async () => {
    const app = createApp({ repository: repository({ latest: draw() }) });
    const response = await app.request("/api/v1/draws/latest");
    const body = await response.json() as any;

    expect(response.status).toBe(200);
    expect(body.data.dataStatus).toBe("synthetic");
    expect(body.data.machineNumbers).toBeNull();
    expect(body.data.source).toMatchObject({ name: "Synthetic fixture", sourceEventId: "sample-001" });
  });

  it("returns an honest 404 when there is no published latest result", async () => {
    const app = createApp({ repository: repository() });
    const response = await app.request("/api/v1/draws/latest");
    expect(response.status).toBe(404);
  });

  it("parses archive filters and defaults paging safely", async () => {
    let captured: DrawSearchFilters | undefined;
    const app = createApp({
      repository: repository({ items: [draw()], captureFilters: (filters) => { captured = filters; } }),
    });

    const response = await app.request("/api/v1/draws?game=monday-special&from=2026-10-01&to=2026-10-31&number=17&numberField=winning");
    expect(response.status).toBe(200);
    expect(captured).toEqual({
      gameSlug: "monday-special",
      from: "2026-10-01",
      to: "2026-10-31",
      number: 17,
      numberField: "winning",
      page: 1,
      pageSize: 25,
    });
  });

  it("rejects invalid number and number-field filters", async () => {
    const app = createApp({ repository: repository() });
    expect((await app.request("/api/v1/draws?number=0")).status).toBe(400);
    expect((await app.request("/api/v1/draws?numberField=anything")).status).toBe(400);
  });

  it("adds a separately labelled sorted display without mutating source order", async () => {
    const source = draw();
    const app = createApp({ repository: repository({ items: [source] }) });
    const response = await app.request("/api/v1/draws?numberView=sorted");
    const body = await response.json() as any;

    expect(body.data.items[0].winningNumbers).toEqual([83, 7, 44, 18, 29]);
    expect(body.data.items[0].numberView).toBe("sorted");
    expect(body.data.items[0].displayWinningNumbers).toEqual([7, 18, 29, 44, 83]);
  });

  it("lists exactly the seven resolved core game names", async () => {
    const app = createApp({ repository: repository() });
    const response = await app.request("/api/v1/games");
    const body = await response.json() as any;
    const slugs = body.data.map((game: any) => game.slug);

    expect(slugs).toHaveLength(7);
    expect(slugs).toContain("sunday-aseda");
    expect(slugs).not.toContain("sunday-special");
    expect(slugs).not.toContain("sunday-bonanza");
  });

  it("returns detail provenance or 404", async () => {
    const app = createApp({ repository: repository({ detail: draw() }) });
    const ok = await app.request("/api/v1/draws/draw-1");
    expect(ok.status).toBe(200);
    const body = await ok.json() as any;
    expect(body.data.source.evidenceRef).toBe("fixture://sample-001");

    const missing = createApp({ repository: repository() });
    expect((await missing.request("/api/v1/draws/missing")).status).toBe(404);
  });
});
