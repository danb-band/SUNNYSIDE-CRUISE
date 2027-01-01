import type { AuthError } from "@supabase/supabase-js";

const MIN_PASSWORD_LENGTH = 6;

export interface NewPasswordErrors {
  password?: string;
  confirmPassword?: string;
}

export function validateNewPassword(password: string, confirmPassword: string): NewPasswordErrors {
  const errors: NewPasswordErrors = {};
  if (password.length < MIN_PASSWORD_LENGTH) {
    errors.password = `비밀번호는 최소 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다`;
  }
  if (password !== confirmPassword) {
    errors.confirmPassword = "비밀번호가 일치하지 않습니다";
  }
  return errors;
}

export function isSessionError(error: AuthError): boolean {
  return (
    error.name === "AuthSessionMissingError" ||
    ["session_not_found", "session_expired", "bad_jwt", "user_not_found"].includes(error.code ?? "")
  );
}

export function getAuthErrorMessage(error: AuthError): string {
  switch (error.code) {
    case "weak_password":
      return "더 안전한 비밀번호를 입력해주세요";
    case "email_address_invalid":
    case "validation_failed":
      return "입력한 내용을 다시 확인해주세요";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "요청이 너무 많습니다. 잠시 후 다시 시도해주세요";
    default:
      return "요청을 처리하지 못했습니다. 잠시 후 다시 시도해주세요";
  }
}
