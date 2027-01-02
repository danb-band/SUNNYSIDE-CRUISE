import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
} from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import {
  getAuthErrorMessage,
  isSessionError,
  validateNewPassword,
} from "@/components/auth/password";

describe("validateNewPassword", () => {
  it("6자 이상이고 확인과 같으면 통과한다", () => {
    expect(validateNewPassword("123456", "123456")).toEqual({});
  });

  it("짧거나 확인과 다르면 해당 칸의 오류를 돌려준다", () => {
    expect(validateNewPassword("12345", "12345")).toEqual({ password: expect.any(String) });
    expect(validateNewPassword("123456", "654321")).toEqual({
      confirmPassword: expect.any(String),
    });
  });
});

describe("인증 오류", () => {
  it("세션이 없거나 만료된 오류만 세션 오류로 본다", () => {
    expect(isSessionError(new AuthSessionMissingError())).toBe(true);
    expect(isSessionError(new AuthApiError("", 403, "session_not_found"))).toBe(true);
    expect(isSessionError(new AuthApiError("", 422, "same_password"))).toBe(false);
    expect(isSessionError(new AuthRetryableFetchError("Failed to fetch", 0))).toBe(false);
  });

  it("영어 원문 대신 한국어로 안내한다", () => {
    expect(getAuthErrorMessage(new AuthApiError("", 429, "over_email_send_rate_limit"))).toContain(
      "너무 많습니다",
    );
    expect(getAuthErrorMessage(new AuthRetryableFetchError("Failed to fetch", 0))).toContain(
      "다시 시도해주세요",
    );
  });
});
