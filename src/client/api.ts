import type { DrawSearchFilters, PublishedDraw } from "../server/repositories/draw-repository";

export interface ClientDraw extends PublishedDraw {
  numberView: "source" | "sorted";
  displayWinningNumbers: number[];
  displayMachineNumbers: number[] | null;
}

export interface GameSummary {
  id: string;
  slug: string;
  name: string;
  weekday: number;
  numberCount: number;
  maxNumber: number;
}

export interface LotteryApi {
  getGames(): Promise<GameSummary[]>;
  getLatest(gameSlug?: string): Promise<ClientDraw | null>;
  searchDraws(filters?: Partial<DrawSearchFilters>): Promise<{
    items: ClientDraw[];
    page: number;
    pageSize: number;
    total: number;
  }>;
  getDraw(drawId: string): Promise<ClientDraw | null>;
}

async function json<T>(response: Response): Promise<T> {
  const body = await response.json() as { data?: T; error?: { message?: string } };
  if (!response.ok) {
    throw new Error(body.error?.message ?? `Request failed with ${response.status}.`);
  }
  if (body.data === undefined) throw new Error("Response did not contain data.");
  return body.data;
}

export const defaultApi: LotteryApi = {
  async getGames() {
    return json<GameSummary[]>(await fetch("/api/v1/games"));
  },

  async getLatest(gameSlug) {
    const params = new URLSearchParams();
    if (gameSlug) params.set("game", gameSlug);
    const suffix = params.size ? `?${params.toString()}` : "";
    const response = await fetch(`/api/v1/draws/latest${suffix}`);
    if (response.status === 404) return null;
    return json<ClientDraw>(response);
  },

  async searchDraws(filters = {}) {
    const params = new URLSearchParams();
    if (filters.gameSlug) params.set("game", filters.gameSlug);
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
    if (filters.number !== undefined) params.set("number", String(filters.number));
    if (filters.numberField) params.set("numberField", filters.numberField);
    if (filters.page) params.set("page", String(filters.page));
    if (filters.pageSize) params.set("pageSize", String(filters.pageSize));
    const response = await fetch(`/api/v1/draws${params.size ? `?${params.toString()}` : ""}`);
    return json<{ items: ClientDraw[]; page: number; pageSize: number; total: number }>(response);
  },

  async getDraw(drawId) {
    const response = await fetch(`/api/v1/draws/${encodeURIComponent(drawId)}`);
    if (response.status === 404) return null;
    return json<ClientDraw>(response);
  },
};
