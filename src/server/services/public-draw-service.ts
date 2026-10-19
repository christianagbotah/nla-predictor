import type {
  DrawRepository,
  DrawSearchFilters,
  Paged,
  PublishedDraw,
} from "../repositories/draw-repository";

function isPublished(draw: PublishedDraw): boolean {
  return draw.verificationState === "published";
}

function matchesNumber(draw: PublishedDraw, filters: DrawSearchFilters): boolean {
  if (filters.number === undefined) return true;
  const field = filters.numberField ?? "either";
  const winningMatch = draw.winningNumbers.includes(filters.number);
  const machineMatch = draw.machineNumbers?.includes(filters.number) ?? false;

  if (field === "winning") return winningMatch;
  if (field === "machine") return machineMatch;
  return winningMatch || machineMatch;
}

export class PublicDrawService {
  constructor(private readonly repository: DrawRepository) {}

  async latest(gameSlug?: string): Promise<PublishedDraw | null> {
    const result = await this.repository.getLatestPublished(gameSlug);
    return result && isPublished(result) ? result : null;
  }

  async search(filters: DrawSearchFilters): Promise<Paged<PublishedDraw>> {
    const page = await this.repository.searchPublished(filters);
    const items = page.items.filter(isPublished).filter((draw) => matchesNumber(draw, filters));
    return { ...page, items, total: items.length };
  }

  async detail(drawId: string): Promise<PublishedDraw | null> {
    const result = await this.repository.getPublishedDetail(drawId);
    return result && isPublished(result) ? result : null;
  }
}
