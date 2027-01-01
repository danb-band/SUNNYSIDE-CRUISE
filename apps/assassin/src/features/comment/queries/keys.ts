export const commentKeys = {
  all: ["comments"] as const,
  bySong: (orgId: string, songId: string) =>
    [...commentKeys.all, "bySong", { orgId, songId }] as const,
};
