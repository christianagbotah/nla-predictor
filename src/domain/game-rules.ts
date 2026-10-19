export type MachineOverlapRule = "unknown" | "allowed" | "disallowed";

export interface GameRules {
  id: string;
  operatorId: string;
  slug: string;
  name: string;
  weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  numberCount: 5;
  minNumber: 1;
  maxNumber: 90;
  machineOverlapRule: MachineOverlapRule;
}

function game(
  slug: string,
  name: string,
  weekday: GameRules["weekday"],
): GameRules {
  return {
    id: `game-${slug}`,
    operatorId: "nla",
    slug,
    name,
    weekday,
    numberCount: 5,
    minNumber: 1,
    maxNumber: 90,
    machineOverlapRule: "unknown",
  };
}

export const GAME_RULES: Record<string, GameRules> = {
  "monday-special": game("monday-special", "Monday Special", 1),
  "lucky-tuesday": game("lucky-tuesday", "Lucky Tuesday", 2),
  "mid-week": game("mid-week", "Mid Week", 3),
  "fortune-thursday": game("fortune-thursday", "Fortune Thursday", 4),
  "friday-bonanza": game("friday-bonanza", "Friday Bonanza", 5),
  "national-weekly-lotto": game("national-weekly-lotto", "National Weekly Lotto", 6),
  "sunday-aseda": game("sunday-aseda", "Sunday Aseda", 0),
};
