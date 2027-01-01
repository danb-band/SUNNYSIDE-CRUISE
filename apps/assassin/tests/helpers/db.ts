import { prisma } from "@libs/prisma/client";
import { TEST_DATABASE_NAME } from "../setup/constants";

/** 모든 데이터를 비운다. 테스트 DB가 아니면 아무것도 지우지 않고 중단한다. */
export async function resetDb() {
  const [{ name }] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  if (name !== TEST_DATABASE_NAME) throw new Error(`Refusing to reset non-test database: ${name}`);

  await prisma.$executeRaw`TRUNCATE auth.users, profiles, org, season, calendar_event CASCADE`;
}
