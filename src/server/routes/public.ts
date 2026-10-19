import { Hono } from "hono";
import { GAME_RULES } from "../../domain/game-rules";
import type { Env } from "../env";
import type {
  DrawRepository,
  DrawSearchFilters,
  NumberField,
  PublishedDraw,
} from "../repositories/draw-repository";
import { PublicDrawService } from "../services/public-draw-service";

export type RepositoryResolver = (env: Env) => DrawRepository;

type NumberView = "source" | "sorted";

function parseNumberView(value: string | undefined): NumberView | null {
  if (value === undefined || value === "" || value === "source") return "source";
  if (value === "sorted") return "sorted";
  return null;
}

function parsePositiveInteger(value: string | undefined, fallback: number, max: number): number | null {
  if (value === undefined || value === "") return fallback;
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return parsed >= 1 && parsed <= max ? parsed : null;
}

function publicDraw(draw: PublishedDraw, numberView: NumberView) {
  const sort = (values: number[]) => [...values].sort((a, b) => a - b);
  return {
    ...draw,
    numberView,
    displayWinningNumbers: numberView === "sorted" ? sort(draw.winningNumbers) : [...draw.winningNumbers],
    displayMachineNumbers: draw.machineNumbers === null
      ? null
      : numberView === "sorted"
        ? sort(draw.machineNumbers)
        : [...draw.machineNumbers],
  };
}

export function createPublicRoutes(resolveRepository: RepositoryResolver) {
  const routes = new Hono<{ Bindings: Env }>();
  const service = (env: Env) => new PublicDrawService(resolveRepository(env));

  routes.get("/status", (c) => c.json({
    data: {
      status: "ok",
      dataMode: c.env?.DATA_MODE ?? null,
    },
  }));

  routes.get("/games", (c) => c.json({
    data: Object.values(GAME_RULES).map((rules) => ({
      id: rules.id,
      slug: rules.slug,
      name: rules.name,
      weekday: rules.weekday,
      numberCount: rules.numberCount,
      maxNumber: rules.maxNumber,
    })),
  }));

  routes.get("/draws/latest", async (c) => {
    const gameSlug = c.req.query("game") || undefined;
    if (gameSlug && !GAME_RULES[gameSlug]) {
      return c.json({ error: { code: "UNKNOWN_GAME", message: "Unknown or unresolved game." } }, 400);
    }
    const numberView = parseNumberView(c.req.query("numberView"));
    if (!numberView) {
      return c.json({ error: { code: "INVALID_NUMBER_VIEW", message: "numberView must be source or sorted." } }, 400);
    }

    const result = await service(c.env).latest(gameSlug);
    if (!result) {
      return c.json({ error: { code: "NO_PUBLISHED_RESULT", message: "No verified published result is available." } }, 404);
    }
    return c.json({ data: publicDraw(result, numberView) });
  });

  routes.get("/draws", async (c) => {
    const gameSlug = c.req.query("game") || undefined;
    if (gameSlug && !GAME_RULES[gameSlug]) {
      return c.json({ error: { code: "UNKNOWN_GAME", message: "Unknown or unresolved game." } }, 400);
    }

    const rawNumber = c.req.query("number");
    let number: number | undefined;
    if (rawNumber !== undefined && rawNumber !== "") {
      if (!/^\d+$/.test(rawNumber)) {
        return c.json({ error: { code: "INVALID_NUMBER", message: "number must be an integer from 1 to 90." } }, 400);
      }
      number = Number(rawNumber);
      if (number < 1 || number > 90) {
        return c.json({ error: { code: "INVALID_NUMBER", message: "number must be an integer from 1 to 90." } }, 400);
      }
    }

    const rawField = c.req.query("numberField");
    let numberField: NumberField | undefined;
    if (rawField !== undefined && rawField !== "") {
      if (rawField !== "winning" && rawField !== "machine" && rawField !== "either") {
        return c.json({ error: { code: "INVALID_NUMBER_FIELD", message: "numberField must be winning, machine or either." } }, 400);
      }
      numberField = rawField;
    }

    const page = parsePositiveInteger(c.req.query("page"), 1, 100000);
    const pageSize = parsePositiveInteger(c.req.query("pageSize"), 25, 100);
    if (page === null || pageSize === null) {
      return c.json({ error: { code: "INVALID_PAGING", message: "page and pageSize must be positive integers; pageSize max is 100." } }, 400);
    }

    const numberView = parseNumberView(c.req.query("numberView"));
    if (!numberView) {
      return c.json({ error: { code: "INVALID_NUMBER_VIEW", message: "numberView must be source or sorted." } }, 400);
    }

    const filters: DrawSearchFilters = {
      ...(gameSlug ? { gameSlug } : {}),
      ...(c.req.query("from") ? { from: c.req.query("from") } : {}),
      ...(c.req.query("to") ? { to: c.req.query("to") } : {}),
      ...(number !== undefined ? { number } : {}),
      ...(numberField ? { numberField } : {}),
      page,
      pageSize,
    };
    const result = await service(c.env).search(filters);
    return c.json({
      data: {
        ...result,
        items: result.items.map((draw) => publicDraw(draw, numberView)),
      },
    });
  });

  routes.get("/draws/:id", async (c) => {
    const numberView = parseNumberView(c.req.query("numberView"));
    if (!numberView) {
      return c.json({ error: { code: "INVALID_NUMBER_VIEW", message: "numberView must be source or sorted." } }, 400);
    }
    const result = await service(c.env).detail(c.req.param("id"));
    if (!result) {
      return c.json({ error: { code: "DRAW_NOT_FOUND", message: "Published draw not found." } }, 404);
    }
    return c.json({ data: publicDraw(result, numberView) });
  });

  return routes;
}
