import { updateTag } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createServerSupabaseClient } from "@libs/supabase/server";

// 사용하는 테스트 파일에서 next/cache, @libs/supabase/server, 해당 service를 vi.mock 해야 한다.

export const USER = { id: "session-user", email: "session@test.local" };

export function signIn(user: { id: string; email?: string } | null) {
  vi.mocked(createServerSupabaseClient).mockResolvedValue({
    auth: { getUser: async () => ({ data: { user } }) },
  } as never);
}

/** 이번 테스트에서 무효화한 서버 캐시 태그 */
export const invalidatedTags = () => vi.mocked(updateTag).mock.calls.map(([tag]) => tag);

export function resetActionMocks() {
  vi.resetAllMocks();
  signIn(USER);
}

type Service = Record<string, unknown>;

export function expectNoServiceCall(service: Service) {
  for (const method of Object.values(service)) expect(method).not.toHaveBeenCalled();
}

interface ActionCase {
  name: string;
  run: () => Promise<unknown>;
  /** 호출해야 하는 service 함수와 인자 */
  calls: [method: string, ...args: unknown[]];
  /** 무효화해야 하는 태그. 조회 action은 생략한다. */
  tags?: string[];
  /** service가 반환하는 값. 무효화할 태그를 결과에서 얻는 action만 지정한다. */
  result?: unknown;
  /** service 결과를 돌려주지 않는 action */
  returnsVoid?: boolean;
}

/** 실패 시 throw하는 action의 공통 규칙: 인증 → service 호출 → 캐시 무효화 */
export function describeActions(
  service: Service,
  cases: ActionCase[],
  unauthorized = "Unauthorized",
) {
  describe.each(cases)(
    "$name",
    ({ run, calls: [method, ...args], tags = [], result = { id: "result" }, returnsVoid }) => {
      const serviceMethod = () => vi.mocked(service[method] as () => Promise<unknown>);

      beforeEach(resetActionMocks);

      it("세션 사용자로 service를 호출하고 해당 캐시를 무효화한다", async () => {
        serviceMethod().mockResolvedValue(result);

        expect(await run()).toBe(returnsVoid ? undefined : result);
        expect(serviceMethod().mock.calls).toEqual([args]);
        expect(invalidatedTags().sort()).toEqual([...tags].sort());
      });

      it("로그인하지 않으면 service를 호출하지 않는다", async () => {
        signIn(null);
        await expect(run()).rejects.toThrow(unauthorized);
        expectNoServiceCall(service);
        expect(invalidatedTags()).toEqual([]);
      });

      it("service가 실패하면 캐시를 무효화하지 않는다", async () => {
        serviceMethod().mockRejectedValue(new Error("fail"));
        await expect(run()).rejects.toThrow("fail");
        expect(invalidatedTags()).toEqual([]);
      });
    },
  );
}
