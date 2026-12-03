import type {
  DrawRepository,
  DrawSearchFilters,
  Paged,
  PublishedDraw,
} from "./draw-repository";

interface BaseRow {
  draw_id: string;
  revision_id: string;
  revision_number: number;
  game_slug: string;
  game_name: string;
  draw_date: string;
  draw_time: string | null;
  order_status: "confirmed" | "unknown";
  data_status: "trusted" | "synthetic";
  verification_state: "published";
  source_id: string;
  source_name: string;
  source_base_url: string | null;
  evidence_ref: string | null;
  source_event_id: string | null;
  source_published_at: string | null;
  acquired_at: string;
  published_at: string | null;
}

interface NumberRow {
  kind: "winning" | "machine";
  position: number;
  value: number;
}

const BASE_SELECT = `
  SELECT
    d.id AS draw_id,
    dr.id AS revision_id,
    dr.revision_number,
    g.slug AS game_slug,
    g.name AS game_name,
    d.draw_date,
    dr.draw_time,
    dr.order_status,
    dr.data_status,
    dr.verification_state,
    s.id AS source_id,
    s.name AS source_name,
    s.base_url AS source_base_url,
    dr.evidence_ref,
    dr.source_event_id,
    dr.source_published_at,
    dr.acquired_at,
    dr.published_at
  FROM draws d
  JOIN games g ON g.id = d.game_id
  JOIN draw_revisions dr ON dr.draw_id = d.id
  JOIN sources s ON s.id = dr.source_id
`;

export class D1DrawRepository implements DrawRepository {
  constructor(private readonly db: D1Database) {}

  async getLatestPublished(gameSlug?: string): Promise<PublishedDraw | null> {
    const filters: DrawSearchFilters = { page: 1, pageSize: 1, ...(gameSlug ? { gameSlug } : {}) };
    const result = await this.searchPublished(filters);
    return result.items[0] ?? null;
  }

  async searchPublished(filters: DrawSearchFilters): Promise<Paged<PublishedDraw>> {
    const { whereSql, bindings } = this.buildWhere(filters);
    const offset = (filters.page - 1) * filters.pageSize;

    const rowsQuery = `${BASE_SELECT} ${whereSql} ORDER BY d.draw_date DESC, dr.published_at DESC LIMIT ? OFFSET ?`;
    const countQuery = `
      SELECT COUNT(*) AS total
      FROM draws d
      JOIN games g ON g.id = d.game_id
      JOIN draw_revisions dr ON dr.draw_id = d.id
      ${whereSql}
    `;

    const [rowsResult, countResult] = await Promise.all([
      this.db.prepare(rowsQuery).bind(...bindings, filters.pageSize, offset).all<BaseRow>(),
      this.db.prepare(countQuery).bind(...bindings).first<{ total: number }>(),
    ]);

    const items = await this.hydrate(rowsResult.results ?? []);
    return {
      items,
      page: filters.page,
      pageSize: filters.pageSize,
      total: Number(countResult?.total ?? 0),
    };
  }

  async getPublishedDetail(drawId: string): Promise<PublishedDraw | null> {
    const query = `${BASE_SELECT}
      WHERE dr.verification_state = 'published' AND d.id = ?
      ORDER BY dr.published_at DESC
      LIMIT 1`;
    const row = await this.db.prepare(query).bind(drawId).first<BaseRow>();
    if (!row) return null;
    return (await this.hydrate([row]))[0] ?? null;
  }

  private buildWhere(filters: DrawSearchFilters): { whereSql: string; bindings: unknown[] } {
    const clauses = ["dr.verification_state = 'published'"];
    const bindings: unknown[] = [];

    if (filters.gameSlug) {
      clauses.push("g.slug = ?");
      bindings.push(filters.gameSlug);
    }
    if (filters.from) {
      clauses.push("d.draw_date >= ?");
      bindings.push(filters.from);
    }
    if (filters.to) {
      clauses.push("d.draw_date <= ?");
      bindings.push(filters.to);
    }
    if (filters.number !== undefined) {
      const field = filters.numberField ?? "either";
      const kinds = field === "either" ? ["winning", "machine"] : [field];
      const placeholders = kinds.map(() => "?").join(", ");
      clauses.push(`EXISTS (
        SELECT 1 FROM draw_numbers search_n
        WHERE search_n.revision_id = dr.id
          AND search_n.value = ?
          AND search_n.kind IN (${placeholders})
      )`);
      bindings.push(filters.number, ...kinds);
    }

    return { whereSql: `WHERE ${clauses.join(" AND ")}`, bindings };
  }

  private async hydrate(rows: BaseRow[]): Promise<PublishedDraw[]> {
    return Promise.all(rows.map(async (row) => {
      const numbers = await this.db
        .prepare("SELECT kind, position, value FROM draw_numbers WHERE revision_id = ? ORDER BY kind, position")
        .bind(row.revision_id)
        .all<NumberRow>();
      const values = numbers.results ?? [];
      const winningNumbers = values
        .filter((number) => number.kind === "winning")
        .sort((a, b) => a.position - b.position)
        .map((number) => number.value);
      const machineValues = values
        .filter((number) => number.kind === "machine")
        .sort((a, b) => a.position - b.position)
        .map((number) => number.value);

      return {
        drawId: row.draw_id,
        revisionId: row.revision_id,
        revisionNumber: row.revision_number,
        gameSlug: row.game_slug,
        gameName: row.game_name,
        drawDate: row.draw_date,
        drawTime: row.draw_time,
        winningNumbers,
        machineNumbers: machineValues.length === 0 ? null : machineValues,
        orderStatus: row.order_status,
        dataStatus: row.data_status,
        verificationState: row.verification_state,
        source: {
          id: row.source_id,
          name: row.source_name,
          baseUrl: row.source_base_url,
          evidenceRef: row.evidence_ref,
          sourceEventId: row.source_event_id,
          sourcePublishedAt: row.source_published_at,
          acquiredAt: row.acquired_at,
        },
        publishedAt: row.published_at,
      } satisfies PublishedDraw;
    }));
  }
}
