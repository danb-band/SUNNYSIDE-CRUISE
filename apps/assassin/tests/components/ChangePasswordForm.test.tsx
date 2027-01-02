// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import { Activity } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createBrowserSupabaseClient } from "@libs/supabase/client";
import { ChangePasswordForm } from "@/components/auth/ChangePasswordForm";
import {
  click,
  errorOf,
  failWith,
  fill,
  linkTo,
  networkError,
  setupAuthServer,
  valueOf,
} from "../helpers/authServer";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const server = setupAuthServer();

const submit = (current: string, password: string, confirm = password) => {
  fill("현재 비밀번호", current);
  fill("새 비밀번호", password);
  fill("새 비밀번호 확인", confirm);
  click("비밀번호 변경");
};

describe("ChangePasswordForm", () => {
  beforeEach(async () => {
    const { auth } = createBrowserSupabaseClient();
    await auth.signInWithPassword({ email: "me@band.test", password: "oldpass1" });
    server.requests.length = 0;
  });

  it("현재 비밀번호와 함께 변경하고 다른 기기만 로그아웃한다", async () => {
    render(<ChangePasswordForm />);
    submit("oldpass1", "newpass1");

    await screen.findByText("비밀번호를 변경하고 다른 기기에서 로그아웃했어요.");
    expect(server.requests).toEqual([
      {
        endpoint: "PUT /user",
        body: expect.objectContaining({ current_password: "oldpass1", password: "newpass1" }),
      },
      { endpoint: "POST /logout?scope=others", body: null },
    ]);
    expect(["현재 비밀번호", "새 비밀번호", "새 비밀번호 확인"].map(valueOf)).toEqual(["", "", ""]);

    const { data } = await createBrowserSupabaseClient().auth.getSession();
    expect(data.session).not.toBeNull();
    expect(push).not.toHaveBeenCalled();
  });

  it("현재 비밀번호가 틀리면 해당 입력칸에 알리고 다시 시도할 수 있다", async () => {
    server.replyOnce("/user", failWith(400, "current_password_invalid"));
    render(<ChangePasswordForm />);
    submit("wrong", "newpass1");

    await waitFor(() => expect(errorOf("현재 비밀번호")).toBe("현재 비밀번호가 올바르지 않습니다"));
    expect(server.endpoints()).toEqual(["PUT /user"]);

    submit("oldpass1", "newpass1");
    await screen.findByRole("status");
    expect(errorOf("현재 비밀번호")).toBeNull();
  });

  it("기존과 같은 비밀번호면 새 비밀번호 칸에 알린다", async () => {
    server.replyOnce("/user", failWith(422, "same_password"));
    render(<ChangePasswordForm />);
    submit("oldpass1", "oldpass1");

    await waitFor(() =>
      expect(errorOf("새 비밀번호")).toBe("현재 비밀번호와 다른 비밀번호를 입력해주세요"),
    );
  });

  it("짧거나 확인과 다르면 요청하지 않고 해당 입력칸에 알린다", async () => {
    render(<ChangePasswordForm />);

    submit("oldpass1", "12345");
    expect(errorOf("새 비밀번호")).toBe("비밀번호는 최소 6자 이상이어야 합니다");
    submit("oldpass1", "newpass1", "newpass2");
    expect(errorOf("새 비밀번호 확인")).toBe("비밀번호가 일치하지 않습니다");
    // SDK는 세션을 비동기로 읽은 뒤 요청하므로, 잘못 보낸 요청이 있다면 도착할 때까지 기다린다.
    await new Promise((resolve) => setTimeout(resolve));
    expect(server.requests).toEqual([]);
  });

  it.each([
    ["요청 횟수 초과", failWith(429, "over_request_rate_limit"), /요청이 너무 많습니다/],
    ["네트워크 오류", networkError, /요청을 처리하지 못했습니다/],
  ])("%s면 입력값을 유지하고 다시 시도할 수 있다", async (_name, reply, message) => {
    server.replyOnce("/user", reply);
    render(<ChangePasswordForm />);
    submit("oldpass1", "newpass1");

    expect((await screen.findByRole("alert")).textContent).toMatch(message);
    expect(valueOf("새 비밀번호")).toBe("newpass1");
    click("비밀번호 변경");
    await screen.findByRole("status");
  });

  it("변경하는 동안에는 다시 제출할 수 없다", async () => {
    render(<ChangePasswordForm />);
    submit("oldpass1", "newpass1");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "변경 중..." }).disabled).toBe(
      true,
    );
    await screen.findByRole("status");
  });

  it("세션이 만료됐으면 로그인 화면으로 보낸다", async () => {
    server.replyOnce("/user", failWith(403, "session_not_found"));
    render(<ChangePasswordForm />);
    submit("oldpass1", "newpass1");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/login"));
  });

  it("다른 기기 로그아웃만 실패하면 변경은 성공으로 안내한다", async () => {
    server.replyOnce("/logout", failWith(500, "unexpected_failure"));
    render(<ChangePasswordForm />);
    submit("oldpass1", "newpass1");
    await screen.findByText(/비밀번호를 변경했어요. 다른 기기는 로그아웃하지 못했을 수 있어요/);
  });

  it("다른 화면에 갔다 오면 입력한 비밀번호가 남지 않는다", () => {
    // cacheComponents를 켠 Next.js는 이전 화면을 Activity로 숨긴 채 유지한다.
    const page = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <ChangePasswordForm />
      </Activity>
    );
    const { rerender } = render(page("visible"));
    fill("현재 비밀번호", "oldpass1");

    rerender(page("hidden"));
    rerender(page("visible"));
    expect(valueOf("현재 비밀번호")).toBe("");
  });

  it("프로필과 비밀번호 찾기로 이동할 수 있다", () => {
    render(<ChangePasswordForm />);
    expect(linkTo("프로필로 돌아가기")).toBe("/profile");
    expect(linkTo("현재 비밀번호를 잊으셨나요?")).toBe("/forgot-password");
  });
});
