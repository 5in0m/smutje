// Hits while typing when an ingredient gets its food: exact, then word start, then contained; pure (F13).

/** Like `normalizeName`, but keeps digits, so "405" finds "Weizenmehl Type 405". */
const fold = (text: string): string => text.toLocaleLowerCase('de-DE').replace(/\s+/g, ' ').trim();

export interface FoodPick {
  id: string;
  name: string;
}

export function foodPicks(text: string, foods: readonly FoodPick[], limit = 8): FoodPick[] {
  const q = fold(text);
  if (q === '') return [];
  const ranked: { food: FoodPick; rank: number }[] = [];
  for (const food of foods) {
    const name = fold(food.name);
    let rank: number;
    if (name === q) rank = 0;
    else if (name.startsWith(q) || name.split(/[\s-]+/).some((word) => word.startsWith(q)))
      rank = 1;
    else if (name.includes(q)) rank = 2;
    else continue;
    ranked.push({ food, rank });
  }
  ranked.sort((a, b) => a.rank - b.rank || a.food.name.localeCompare(b.food.name, 'de'));
  return ranked.slice(0, limit).map((entry) => entry.food);
}
