import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

// Supabase SDK는 실제 코드를 쓰고 인증 서버의 응답만 대신한다.
// 사용하는 테스트 파일은 jsdom 환경이어야 한다.

interface AuthRequest {
  /** 예: "PUT /user", "POST /logout?scope=global" */
  endpoint: string;
  body: Record<string, unknown> | null;
}
type Reply = () => Response | Promise<Response>;

const token = (payload: object) =>
  [{ alg: "HS256", typ: "JWT" }, payload, "signature"]
    .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
    .join(".");

const user = { id: "user", email: "me@band.test", aud: "authenticated" };
const session = () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  return {
    access_token: token({ sub: user.id, exp: expiresAt }),
    refresh_token: "refresh",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: expiresAt,
    user,
  };
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "X-Supabase-Api-Version": "2024-01-01" },
  });

export const failWith =
  (status: number, code: string): Reply =>
  () =>
    json({ code, message: `server message: ${code}` }, status);
export const networkError: Reply = () => Promise.reject(new TypeError("Failed to fetch"));

const defaultReplies: Record<string, Reply> = {
  "/token": () => json(session()),
  "/signup": () => json(session()),
  "/recover": () => json({}),
  "/verify": () => json(session()),
  "/user": () => json(user),
  "/logout": () => new Response(null, { status: 204 }),
};

/** 인증 서버를 대신한다. 받은 요청은 requests에 쌓이고, replyOnce로 다음 응답을 바꾼다. */
export function setupAuthServer() {
  const requests: AuthRequest[] = [];
  const replies = new Map<string, Reply>();

  beforeEach(() => {
    requests.length = 0;
    replies.clear();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://auth.test");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
      const url = new URL(input);
      const path = url.pathname.replace("/auth/v1", "");
      requests.push({
        endpoint: `${init.method} ${path}${url.search}`,
        body: init.body ? JSON.parse(init.body as string) : null,
      });
      const reply = replies.get(path) ?? defaultReplies[path];
      if (!reply) throw new Error(`Unexpected request: ${input}`);
      replies.delete(path);
      return reply();
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    for (const cookie of document.cookie.split("; ")) {
      document.cookie = `${cookie.split("=")[0]}=; path=/; max-age=0`;
    }
  });

  return {
    requests,
    endpoints: () => requests.map(({ endpoint }) => endpoint),
    replyOnce: (path: string, reply: Reply) => void replies.set(path, reply),
  };
}

export const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
export const valueOf = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value;
export const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));
export const linkTo = (name: string) => screen.getByRole("link", { name }).getAttribute("href");

/** 입력칸 아래에 연결된 오류 문구 */
export function errorOf(label: string) {
  const id = screen.getByLabelText(label).getAttribute("aria-describedby");
  return id && document.getElementById(id)?.textContent;
}
