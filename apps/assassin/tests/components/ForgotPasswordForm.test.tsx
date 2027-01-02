// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";
import {
  click,
  failWith,
  fill,
  linkTo,
  networkError,
  setupAuthServer,
  valueOf,
} from "../helpers/authServer";

const server = setupAuthServer();
const resendButton = () => screen.getByRole<HTMLButtonElement>("button", { name: /다시 보내기/ });
const editButton = () =>
  screen.getByRole<HTMLButtonElement>("button", { name: "이메일 다시 입력" });

const submit = async (email = "me@band.test") => {
  fill("이메일", email);
  // 가짜 타이머를 쓰는 테스트에서도 응답까지 기다린다.
  await act(async () => {
    click("재설정 메일 받기");
    await vi.waitFor(() => expect(server.requests.length).toBeGreaterThan(0));
  });
  await act(async () => {});
};

describe("ForgotPasswordForm", () => {
  it("입력한 이메일로 재설정 메일을 요청하고, 가입 여부를 단정하지 않는 안내를 보여준다", async () => {
    render(<ForgotPasswordForm />);
    await submit();

    expect(server.requests).toEqual([
      { endpoint: "POST /recover", body: expect.objectContaining({ email: "me@band.test" }) },
    ]);
    await screen.findByText("메일을 확인해주세요");
    screen.getByText(/me@band\.test로 가입된 계정이 있다면 재설정 링크를 보냈어요/);
  });

  it("60초가 지나야 다시 보낼 수 있다", async () => {
    let respond!: (response: Response) => void;
    vi.useFakeTimers();
    render(<ForgotPasswordForm />);
    await submit();
    expect(resendButton().disabled).toBe(true);

    await act(() => vi.advanceTimersByTimeAsync(59_000));
    expect(resendButton().disabled).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(resendButton().disabled).toBe(false);

    server.replyOnce("/recover", () => new Promise((resolve) => (respond = resolve)));
    await act(async () => click("다시 보내기"));
    // 응답이 온 뒤 입력 화면이 안내 화면으로 바뀌지 않도록, 보내는 동안에는 막는다.
    expect(editButton().disabled).toBe(true);
    expect(resendButton().disabled).toBe(true);
    respond(Response.json({}));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(server.endpoints()).toEqual(["POST /recover", "POST /recover"]);
    expect(resendButton().disabled).toBe(true);
  });

  it("메일 앱에 다녀오느라 화면이 멈췄어도 60초가 지났으면 다시 보낼 수 있다", async () => {
    vi.useFakeTimers();
    render(<ForgotPasswordForm />);
    await submit();

    vi.setSystemTime(Date.now() + 60_000);
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(resendButton().disabled).toBe(false);
  });

  it("이메일을 잘못 적었으면 다시 입력할 수 있다", async () => {
    render(<ForgotPasswordForm />);
    await submit("wrong@band.test");
    await screen.findByText("메일을 확인해주세요");

    click("이메일 다시 입력");
    expect(valueOf("이메일")).toBe("wrong@band.test");
  });

  it.each([
    ["요청 횟수 초과", failWith(429, "over_email_send_rate_limit"), /요청이 너무 많습니다/],
    ["네트워크 오류", networkError, /요청을 처리하지 못했습니다/],
  ])("%s면 한국어로 안내하고 다시 시도할 수 있다", async (_name, reply, message) => {
    server.replyOnce("/recover", reply);
    render(<ForgotPasswordForm />);
    await submit();

    expect((await screen.findByRole("alert")).textContent).toMatch(message);
    expect(valueOf("이메일")).toBe("me@band.test");
    click("재설정 메일 받기");
    await screen.findByText("메일을 확인해주세요");
  });

  it("로그인하지 않았으면 빈 이메일과 로그인 링크를 보여준다", () => {
    render(<ForgotPasswordForm />);
    expect(valueOf("이메일")).toBe("");
    expect(linkTo("로그인으로 돌아가기")).toBe("/login");
  });

  it("로그인했으면 이메일을 채우고 비밀번호 변경 화면으로 돌아가게 한다", () => {
    render(<ForgotPasswordForm userEmail="me@band.test" />);
    expect(valueOf("이메일")).toBe("me@band.test");
    expect(linkTo("비밀번호 변경으로 돌아가기")).toBe("/profile/password");
  });
});
