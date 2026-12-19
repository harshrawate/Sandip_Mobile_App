/** Newest first by `created_at`, ties broken by the higher id (shared by every mock list that orders like the backend). */
export function newestFirst(a: { created_at: string; id: number }, b: { created_at: string; id: number }): number {
  return a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : b.id - a.id;
}
