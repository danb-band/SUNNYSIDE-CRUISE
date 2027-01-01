import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import type { TestProject } from "vitest/node";
import { TEST_DATABASE_NAME } from "./constants";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

const appRoot = fileURLToPath(new URL("../../", import.meta.url));
const readSql = (path: string) => readFileSync(`${appRoot}${path}`, "utf8");

// Prisma 스키마로 표현되지 않는 트리거와 인덱스가 들어 있는 마이그레이션. 모두 재실행할 수 있다.
const MIGRATIONS = [
  "20260218090200_add_song_like.sql",
  "20260316000000_add_profile_real_name.sql",
  "20260407000000_org_invite_constraints_and_rls.sql",
];

// schema.prisma의 orgId는 nullable이라 db push가 FK를 ON DELETE SET NULL로 만든다.
// 마이그레이션(20260320000000, 20260320000001)의 정의인 NOT NULL과 NO ACTION으로 맞춘다.
const ORG_ID_CONSTRAINTS = ["season", "calendar_event"]
  .map(
    (table) => `
      ALTER TABLE ${table} ALTER COLUMN "orgId" SET NOT NULL;
      ALTER TABLE ${table} DROP CONSTRAINT "${table}_orgId_fkey";
      ALTER TABLE ${table} ADD CONSTRAINT "${table}_orgId_fkey"
        FOREIGN KEY ("orgId") REFERENCES org(id);
    `,
  )
  .join("");

export default async function setup(project: TestProject) {
  const container = await new PostgreSqlContainer("postgres:17")
    .withDatabase(TEST_DATABASE_NAME)
    .start();

  const runSql = async (name: string, sql: string) => {
    const target = `/tmp/${name}`;
    await container.copyContentToContainer([{ content: sql, target }]);
    const { exitCode, output } = await container.exec([
      "psql",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      container.getUsername(),
      "-d",
      TEST_DATABASE_NAME,
      "-f",
      target,
    ]);
    if (exitCode !== 0) throw new Error(`${name} failed:\n${output}`);
  };

  try {
    const databaseUrl = container.getConnectionUri();

    await runSql("bootstrap.sql", readSql("tests/setup/bootstrap.sql"));
    // dotenv는 이미 있는 환경변수를 덮어쓰지 않으므로 .env의 주소 대신 컨테이너 주소가 쓰인다.
    execFileSync("pnpm", ["exec", "prisma", "db", "push"], {
      cwd: appRoot,
      env: { ...process.env, VERCEL: "", DIRECT_URL: databaseUrl, DATABASE_URL: databaseUrl },
      stdio: "pipe",
    });
    for (const file of MIGRATIONS) await runSql(file, readSql(`supabase/migrations/${file}`));
    await runSql("org_id_constraints.sql", ORG_ID_CONSTRAINTS);

    project.provide("databaseUrl", databaseUrl);
  } catch (error) {
    await container.stop();
    throw error;
  }

  return async () => {
    await container.stop();
  };
}
