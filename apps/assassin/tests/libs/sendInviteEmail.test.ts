import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendInviteEmail } from "@libs/email/sendInviteEmail";

// Resend SDK는 그대로 쓰고 네트워크 요청만 막는다. 클라이언트는 import 시점에 키를 읽는다.
vi.hoisted(() => {
  process.env.RESEND_API_KEY = "test";
});

const params = {
  to: "guest@test.local",
  orgName: "밴드",
  inviterName: "초대자",
  role: "MEMBER",
  expiresAt: new Date("2026-07-10T12:00:00.000Z"),
  token: "invite-token",
};
const fetchMock = vi.fn<typeof fetch>();
const sentEmail = () => JSON.parse(fetchMock.mock.calls[0][1]?.body as string);

describe("sendInviteEmail", () => {
  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue(Response.json({ id: "email" }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://band.test");
    vi.stubEnv("RESEND_FROM_EMAIL", "invite@band.test");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("초대 링크, 초대자, 만료일을 담아 보낸다", async () => {
    expect(await sendInviteEmail(params)).toEqual({ sent: true });
    expect(sentEmail()).toMatchObject({
      from: "invite@band.test",
      to: "guest@test.local",
      subject: "[밴드] 밴드 초대장",
    });
    const { html } = sentEmail();
    expect(html).toContain('href="https://band.test/invite/accept?token=invite-token"');
    expect(html).toContain("초대자님이 <strong>밴드</strong>에 초대했습니다.");
    expect(html).toContain("2026년 7월 10일");
    expect(html).toContain("<strong>MEMBER</strong>");
  });

  it("초대자 이름이 없으면 생략한다", async () => {
    await sendInviteEmail({ ...params, inviterName: undefined });
    expect(sentEmail().html).toContain("<p><strong>밴드</strong>에 초대했습니다.</p>");
  });

  it("Resend가 거부하면 실패 이유를 반환한다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockResolvedValue(
      Response.json(
        { name: "validation_error", message: "거부", statusCode: 403 },
        { status: 403 },
      ),
    );
    expect(await sendInviteEmail(params)).toEqual({ sent: false, error: "거부" });
  });

  it("네트워크 오류면 실패를 반환한다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockRejectedValue(new Error("network"));
    expect(await sendInviteEmail(params)).toEqual({ sent: false, error: expect.any(String) });
  });

  it("서버 시간대가 UTC여도 만료일을 한국 날짜로 표시한다", async () => {
    vi.stubEnv("TZ", "UTC");
    await sendInviteEmail({ ...params, expiresAt: new Date("2026-07-11T08:00:00+09:00") });
    expect(sentEmail().html).toContain("2026년 7월 11일");
  });

  it("이름의 HTML은 글자 그대로 표시한다", async () => {
    const name = `<a href="https://evil.test">'클릭' & 확인</a>`;
    const escaped =
      "&lt;a href=&quot;https://evil.test&quot;&gt;&#39;클릭&#39; &amp; 확인&lt;/a&gt;";
    await sendInviteEmail({ ...params, orgName: name, inviterName: name });
    const { html, subject } = sentEmail();
    expect(html).toContain(`<p>${escaped}님이 <strong>${escaped}</strong>에 초대했습니다.</p>`);
    // 제목은 HTML이 아니므로 그대로 둔다.
    expect(subject).toBe(`[${name}] 밴드 초대장`);
  });
});
