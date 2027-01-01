// @vitest-environment jsdom
import { render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LoginPage from "@/app/login/page";
import SignupPage from "@/app/signup/page";
import { click, fill, linkTo, setupAuthServer } from "../helpers/authServer";

const navigation = vi.hoisted(() => ({ push: vi.fn(), query: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navigation.push }),
  useSearchParams: () => new URLSearchParams(navigation.query),
}));

setupAuthServer();

const login = () => {
  render(<LoginPage />);
  fill("이메일", "me@band.test");
  fill("비밀번호", "oldpass1");
  click("로그인");
};
const signup = () => {
  render(<SignupPage />);
  fill("이름", "나");
  fill("이메일", "me@band.test");
  fill("비밀번호", "oldpass1");
  fill("비밀번호 확인", "oldpass1");
  click("회원가입");
};

describe.each([
  ["로그인", login],
  ["회원가입", signup],
])("%s 후 이동", (_name, submit) => {
  beforeEach(() => {
    navigation.query = "";
  });

  it.each([
    ["next가 없으면 홈", "", "/"],
    ["앱 내부 경로면 그 경로", "next=%2Finvite%2Faccept%3Fid%3D1", "/invite/accept?id=1"],
    ["외부 주소면 홈", "next=https%3A%2F%2Fevil.test", "/"],
    ["//로 시작하는 외부 주소면 홈", "next=%2F%2Fevil.test", "/"],
  ])("%s로 보낸다", async (_case, query, expected) => {
    navigation.query = query;
    submit();
    await waitFor(() => expect(navigation.push.mock.calls).toEqual([[expected]]));
  });
});

it("로그인 화면에서 비밀번호 찾기로 이동할 수 있다", () => {
  render(<LoginPage />);
  expect(linkTo("비밀번호를 잊으셨나요?")).toBe("/forgot-password");
});
