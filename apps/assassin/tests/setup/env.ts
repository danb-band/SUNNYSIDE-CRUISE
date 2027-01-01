import { inject } from "vitest";

// Prisma 클라이언트는 import 시점에 DIRECT_URL을 읽으므로 테스트 파일보다 먼저 덮어쓴다.
const databaseUrl = inject("databaseUrl");
process.env.VERCEL = "";
process.env.DIRECT_URL = databaseUrl;
process.env.DATABASE_URL = databaseUrl;
