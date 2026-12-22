export type Capability = "library" | "playtime" | "achievements" | "daily";
export interface Provider<Game, Achievement> {
  capabilities(): readonly Capability[];
  checkAuth(): Promise<boolean>;
  healthCheck(): Promise<boolean>;
  syncLibrary(cursor?: string): Promise<Game[]>;
  syncPlaytime(cursor?: string): Promise<Game[]>;
  syncAchievements(id: string, cursor?: string): Promise<Achievement[]>;
  syncDailyActivity?(cursor?: string): Promise<unknown[]>;
  normalize(raw: unknown): Game[];
}
