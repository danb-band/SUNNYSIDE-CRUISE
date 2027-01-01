// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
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

const server = setupAuthServer();

const submit = (password: string, confirm = password) => {
  fill("새 비밀번호", password);
  fill("새 비밀번호 확인", confirm);
  click("비밀번호 변경");
};
const expectNoSavedSession = () => {
  expect(document.cookie).toBe("");
  expect(localStorage.length).toBe(0);
};

describe("ResetPasswordForm", () => {
  it("링크를 열기만 해서는 토큰을 사용하지 않는다", () => {
    render(<ResetPasswordForm tokenHash="token" />);
    expect(server.requests).toEqual([]);
  });

  it("저장하면 토큰 확인, 비밀번호 변경, 모든 기기 로그아웃을 차례로 실행한다", async () => {
    render(<ResetPasswordForm tokenHash="token" />);
    submit("newpass1");

    await screen.findByText("비밀번호를 변경했어요");
    screen.getByText(/모든 기기에서 로그아웃했어요/);
    expect(linkTo("로그인하기")).toBe("/login");
    expect(server.requests).toEqual([
      {
        endpoint: "POST /verify",
        body: expect.objectContaining({ token_hash: "token", type: "recovery" }),
      },
      { endpoint: "PUT /user", body: expect.objectContaining({ password: "newpass1" }) },
      { endpoint: "POST /logout?scope=global", body: null },
    ]);
    expectNoSavedSession();
  });

  it("연달아 눌러도 한 번만 쓸 수 있는 토큰을 두 번 보내지 않는다", async () => {
    render(<ResetPasswordForm tokenHash="token" />);
    const button = screen.getByRole("button", { name: "비밀번호 변경" });
    submit("newpass1");
    fireEvent.click(button);

    await screen.findByText("비밀번호를 변경했어요");
    expect(server.endpoints().filter((endpoint) => endpoint === "POST /verify")).toHaveLength(1);
  });

  it("짧거나 확인과 다르면 요청하지 않고 해당 입력칸에 알린다", () => {
    render(<ResetPasswordForm tokenHash="token" />);

    submit("12345");
    expect(errorOf("새 비밀번호")).toBe("비밀번호는 최소 6자 이상이어야 합니다");
    expect(errorOf("새 비밀번호 확인")).toBeNull();

    submit("newpass1", "newpass2");
    expect(errorOf("새 비밀번호")).toBeNull();
    expect(errorOf("새 비밀번호 확인")).toBe("비밀번호가 일치하지 않습니다");

    expect(server.requests).toEqual([]);
  });

  it("토큰이 없으면 올바르지 않은 링크라고 안내한다", () => {
    render(<ResetPasswordForm />);
    screen.getByText("올바르지 않은 링크예요");
    expect(linkTo("메일 다시 받기")).toBe("/forgot-password");
  });

  it("만료됐거나 사용한 링크면 메일을 다시 받게 한다", async () => {
    server.replyOnce("/verify", failWith(403, "otp_expired"));
    render(<ResetPasswordForm tokenHash="token" />);
    submit("newpass1");

    await screen.findByText("만료된 링크예요");
    expect(linkTo("메일 다시 받기")).toBe("/forgot-password");
    expect(server.endpoints()).toEqual(["POST /verify"]);
  });

  it("토큰을 확인한 뒤 세션이 끊기면 메일을 다시 받게 한다", async () => {
    server.replyOnce("/user", failWith(403, "session_not_found"));
    render(<ResetPasswordForm tokenHash="token" />);
    submit("newpass1");
    await screen.findByText("만료된 링크예요");
  });

  it("기존과 같은 비밀번호면 안내하고, 토큰을 다시 쓰지 않고 재시도한다", async () => {
    server.replyOnce("/user", failWith(422, "same_password"));
    render(<ResetPasswordForm tokenHash="token" />);
    submit("oldpass1");

    expect((await screen.findByRole("alert")).textContent).toMatch(/현재 사용 중인 비밀번호예요/);
    // 이대로 나가도 로그인된 상태가 남지 않는다.
    expectNoSavedSession();

    submit("newpass1");
    await screen.findByText("비밀번호를 변경했어요");
    expect(server.endpoints()).toEqual([
      "POST /verify",
      "PUT /user",
      "PUT /user",
      "POST /logout?scope=global",
    ]);
  });

  it.each([
    ["토큰 확인 중 네트워크 오류", "/verify", networkError, /요청을 처리하지 못했습니다/],
    ["비밀번호 변경 중 네트워크 오류", "/user", networkError, /요청을 처리하지 못했습니다/],
    ["요청 횟수 초과", "/verify", failWith(429, "over_request_rate_limit"), /요청이 너무 많습니다/],
  ])("%s면 입력값을 유지하고 다시 시도할 수 있다", async (_name, path, reply, message) => {
    server.replyOnce(path, reply);
    render(<ResetPasswordForm tokenHash="token" />);
    submit("newpass1");

    expect((await screen.findByRole("alert")).textContent).toMatch(message);
    expect(valueOf("새 비밀번호")).toBe("newpass1");
    click("비밀번호 변경");
    await screen.findByText("비밀번호를 변경했어요");
  });

  it("로그아웃만 실패하면 변경은 성공으로 안내한다", async () => {
    server.replyOnce("/logout", failWith(500, "unexpected_failure"));
    render(<ResetPasswordForm tokenHash="token" />);
    submit("newpass1");

    await screen.findByText("비밀번호를 변경했어요");
    screen.getByText(/다른 기기는 로그아웃하지 못했을 수 있어요/);
  });
});
