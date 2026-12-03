import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app";
import type { DrawCandidate } from "../../src/shared/draw-types";
import type {
  AdminStore,
  ImportCommitRecord,
  ImportReviewInput,
  ReviewDecisionInput,
  StoredImportPreview,
} from "../../src/server/repositories/admin-store";
import type { DrawRepository } from "../../src/server/repositories/draw-repository";
import type { Env } from "../../src/server/env";

const publicRepository: DrawRepository = {
  async getLatestPublished() { return null; },
  async searchPublished(filters) { return { items: [], page: filters.page, pageSize: filters.pageSize, total: 0 }; },
  async getPublishedDetail() { return null; },
};

class FakeAdminStore implements AdminStore {
  preview: StoredImportPreview | null = null;
  staged: DrawCandidate[] = [];
  reviews: ImportReviewInput[] = [];
  commit: ImportCommitRecord | null = null;
  publishedInput: ReviewDecisionInput | null = null;
  rejectedInput: ReviewDecisionInput | null = null;

  async getSource(sourceId: string) {
    return sourceId === "source-sample"
      ? { id: sourceId, operatorId: "nla", trustStatus: "approved" as const, overlapRule: "unknown" as const }
      : null;
  }
  async savePreview(preview: StoredImportPreview) { this.preview = preview; }
  async loadPreview(id: string) { return this.preview?.id === id ? this.preview : null; }
  async findPublished() { return null; }
  async stageRevision(candidate: DrawCandidate) {
    this.staged.push(candidate);
    return { drawId: "draw-1", revisionId: `rev-${this.staged.length}` };
  }
  async createReviewItem(input: ImportReviewInput) { this.reviews.push(input); }
  async markBatchCommitted(_batchId: string, result: ImportCommitRecord) { this.commit = result; }
  async listReviews() {
    return [{
      id: "review-1",
      drawId: "draw-1",
      incomingRevisionId: "rev-1",
      publishedRevisionId: null,
      kind: "correction",
      status: "open",
      reason: "needs review",
      createdAt: "2026-10-19T12:00:00Z",
    }];
  }
  async getRevisionForDecision(revisionId: string) {
    return {
      revisionId,
      drawId: "draw-1",
      verificationState: "pending" as const,
      currentPublishedRevisionId: "rev-live",
    };
  }
  async applyPublishDecision(input: ReviewDecisionInput) {
    this.publishedInput = input;
    return {
      revisionId: input.revisionId,
      drawId: input.drawId,
      verificationState: "published" as const,
      supersededRevisionId: input.currentPublishedRevisionId,
    };
  }
  async applyRejectDecision(input: ReviewDecisionInput) {
    this.rejectedInput = input;
    return { revisionId: input.revisionId, drawId: input.drawId, verificationState: "rejected" as const };
  }
  async getDrawHistory() {
    return [{
      revisionId: "rev-live",
      revisionNumber: 1,
      verificationState: "published",
      action: "published",
      actor: "admin",
      reason: null,
      createdAt: "2026-10-19T11:00:00Z",
    }];
  }
}

const env = {
  DATA_MODE: "synthetic",
  ADMIN_PREVIEW_TOKEN: "preview-secret-token",
  ADMIN_SESSION_SECRET: "session-secret-with-sufficient-entropy",
  DB: {} as D1Database,
  EVIDENCE: {} as R2Bucket,
} satisfies Env;

function extractCookie(response: Response): string {
  const setCookie = response.headers.get("set-cookie") ?? "";
  return setCookie.split(";")[0];
}

function fixture(): string {
  return readFileSync(resolve("fixtures/import/valid-without-machines.csv"), "utf8");
}

async function login(app: ReturnType<typeof createApp>) {
  const response = await app.request(
    "https://preview.example.test/api/admin/session",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: env.ADMIN_PREVIEW_TOKEN }),
    },
    env,
  );
  return { response, cookie: extractCookie(response) };
}

describe("admin API", () => {
  it("rejects invalid login without echoing the submitted secret", async () => {
    const app = createApp({ repository: publicRepository, adminStore: new FakeAdminStore() });
    const response = await app.request(
      "https://preview.example.test/api/admin/session",
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: "wrong-secret" }) },
      env,
    );
    const text = await response.text();

    expect(response.status).toBe(401);
    expect(text).not.toContain("wrong-secret");
    expect(text).not.toContain(env.ADMIN_PREVIEW_TOKEN);
  });

  it("sets a secure HttpOnly Strict session cookie and never returns the raw preview token", async () => {
    const app = createApp({ repository: publicRepository, adminStore: new FakeAdminStore() });
    const { response, cookie } = await login(app);
    const setCookie = response.headers.get("set-cookie") ?? "";
    const text = await response.text();

    expect(response.status).toBe(200);
    expect(cookie).toMatch(/^nla_admin_session=/);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Strict");
    expect(setCookie).toContain("Secure");
    expect(text).not.toContain(env.ADMIN_PREVIEW_TOKEN);
  });

  it("rejects protected routes without a valid admin session", async () => {
    const app = createApp({ repository: publicRepository, adminStore: new FakeAdminStore() });
    expect((await app.request("https://preview.example.test/api/admin/reviews", {}, env)).status).toBe(401);
  });

  it("previews and commits CSV imports through an authenticated session", async () => {
    const store = new FakeAdminStore();
    const app = createApp({ repository: publicRepository, adminStore: store });
    const { cookie } = await login(app);

    const previewResponse = await app.request(
      "https://preview.example.test/api/admin/imports/preview",
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ sourceId: "source-sample", dataStatus: "synthetic", csvText: fixture() }),
      },
      env,
    );
    const preview = await previewResponse.json() as any;
    expect(previewResponse.status).toBe(200);
    expect(preview.data.validRows).toBe(1);
    expect(preview.data.rows[0].candidate.machineNumbers).toBeNull();

    const commitResponse = await app.request(
      `https://preview.example.test/api/admin/imports/${preview.data.id}/commit`,
      { method: "POST", headers: { cookie } },
      env,
    );
    const committed = await commitResponse.json() as any;
    expect(commitResponse.status).toBe(200);
    expect(committed.data).toMatchObject({ staged: 1, invalidSkipped: 0 });
  });

  it("lists reviews, publishes/rejects revisions and exposes history only when authenticated", async () => {
    const store = new FakeAdminStore();
    const app = createApp({ repository: publicRepository, adminStore: store });
    const { cookie } = await login(app);

    const reviews = await app.request("https://preview.example.test/api/admin/reviews", { headers: { cookie } }, env);
    expect(reviews.status).toBe(200);

    const publish = await app.request(
      "https://preview.example.test/api/admin/revisions/rev-1/publish",
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ actor: "admin@example.test", reason: "verified" }),
      },
      env,
    );
    expect(publish.status).toBe(200);
    expect(store.publishedInput?.currentPublishedRevisionId).toBe("rev-live");

    const reject = await app.request(
      "https://preview.example.test/api/admin/revisions/rev-2/reject",
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ actor: "admin@example.test", reason: "not corroborated" }),
      },
      env,
    );
    expect(reject.status).toBe(200);
    expect(store.rejectedInput?.reason).toBe("not corroborated");

    const history = await app.request("https://preview.example.test/api/admin/draws/draw-1/history", { headers: { cookie } }, env);
    const historyBody = await history.json() as any;
    expect(history.status).toBe(200);
    expect(historyBody.data[0].revisionId).toBe("rev-live");
  });
});
