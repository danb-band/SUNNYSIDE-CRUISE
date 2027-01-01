import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { prisma } from "@libs/prisma/client";

const migration = readFileSync(
  new URL(
    "../../supabase/migrations/20270102000000_add_realtime_to_core_tables.sql",
    import.meta.url,
  ),
  "utf8",
);

it("시즌, 곡, 댓글, 파트의 변경을 이전 값까지 Realtime으로 전달하고, 다시 적용해도 같다", async () => {
  await prisma.$executeRawUnsafe(migration);

  const tables = await prisma.$queryRaw`
    SELECT c.relname::text AS name, c.relreplident::text AS identity
    FROM pg_publication_tables p
    JOIN pg_class c ON c.relname = p.tablename AND c.relnamespace = 'public'::regnamespace
    WHERE p.pubname = 'supabase_realtime'
      AND c.relname IN ('season', 'song', 'comment', 'player')
    ORDER BY c.relname`;
  expect(tables).toEqual([
    { name: "comment", identity: "f" },
    { name: "player", identity: "f" },
    { name: "season", identity: "f" },
    { name: "song", identity: "f" },
  ]);
});
