type Game = {
  id: string;
  provider: string;
  work_id?: string | null;
  lifetime: string | number | null;
};

export function lifetimeStats(library: Game[]) {
  const works = new Map<
    string,
    { id: string; value: number; versions: number }
  >();
  const platforms: Record<string, number> = {};
  let value: number | null = null;
  for (const game of library) {
    if (game.lifetime == null) continue;
    const seconds = Number(game.lifetime);
    if (!Number.isSafeInteger(seconds) || seconds < 0) continue;
    value = (value ?? 0) + seconds;
    if (!seconds) continue;
    platforms[game.provider] = (platforms[game.provider] ?? 0) + seconds;
    const key = game.work_id ?? game.id;
    const work = works.get(key) ?? { id: game.id, value: 0, versions: 0 };
    work.value += seconds;
    work.versions++;
    works.set(key, work);
  }
  return {
    value,
    platforms,
    ranking: [...works.values()].sort((a, b) => b.value - a.value),
  };
}
