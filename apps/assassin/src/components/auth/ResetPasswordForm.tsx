"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { createMemorySupabaseClient } from "@libs/supabase/client";
import { Button } from "@/components/ui/button";
import { AuthCard } from "./AuthCard";
import { PasswordField } from "./PasswordField";
import {
  getAuthErrorMessage,
  isSessionError,
  validateNewPassword,
  type NewPasswordErrors,
} from "./password";

type Status = "editing" | "expired" | "done" | "doneWithoutSignOut";

interface ResetPasswordFormProps {
  tokenHash?: string;
}

export function ResetPasswordForm({ tokenHash }: ResetPasswordFormProps) {
  // 링크는 한 번만 쓸 수 있다. 확인을 마친 클라이언트를 보관해 비밀번호 변경만 다시 시도한다.
  const verifiedClient = useRef<ReturnType<typeof createMemorySupabaseClient> | null>(null);
  const [status, setStatus] = useState<Status>("editing");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<NewPasswordErrors>({});
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const resetPassword = async (tokenHash: string) => {
    if (!verifiedClient.current) {
      const client = createMemorySupabaseClient();
      const { error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });
      if (error) {
        if (error.code === "otp_expired") setStatus("expired");
        else setError(getAuthErrorMessage(error));
        return;
      }
      verifiedClient.current = client;
    }

    const { auth } = verifiedClient.current;
    const { error } = await auth.updateUser({ password });
    if (error) {
      if (isSessionError(error)) setStatus("expired");
      else if (error.code === "same_password") {
        setError(
          "현재 사용 중인 비밀번호예요. 이 비밀번호로 로그인하거나 다른 비밀번호를 입력해주세요.",
        );
      } else setError(getAuthErrorMessage(error));
      return;
    }

    const { error: signOutError } = await auth.signOut({ scope: "global" });
    setStatus(signOutError ? "doneWithoutSignOut" : "done");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenHash) return;

    setError("");
    const errors = validateNewPassword(password, confirmPassword);
    setFieldErrors(errors);
    if (errors.password || errors.confirmPassword) return;

    setIsLoading(true);
    await resetPassword(tokenHash);
    setIsLoading(false);
  };

  if (!tokenHash || status === "expired") {
    return (
      <AuthCard
        title={tokenHash ? "만료된 링크예요" : "올바르지 않은 링크예요"}
        description={
          tokenHash
            ? "링크가 만료되었거나 이미 사용됐어요. 재설정 메일을 다시 받아주세요."
            : "메일의 링크를 다시 확인하거나 재설정 메일을 다시 받아주세요."
        }
      >
        <Button asChild className="w-full bg-blue-500 hover:bg-blue-600 text-white">
          <Link href="/forgot-password">메일 다시 받기</Link>
        </Button>
      </AuthCard>
    );
  }

  if (status === "done" || status === "doneWithoutSignOut") {
    return (
      <AuthCard
        title="비밀번호를 변경했어요"
        description={
          status === "done"
            ? "모든 기기에서 로그아웃했어요. 새 비밀번호로 로그인해주세요."
            : "새 비밀번호로 로그인해주세요. 다른 기기는 로그아웃하지 못했을 수 있어요."
        }
      >
        <Button asChild className="w-full bg-blue-500 hover:bg-blue-600 text-white">
          <Link href="/login">로그인하기</Link>
        </Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="비밀번호 재설정" description="새로 사용할 비밀번호를 입력해주세요">
      <form onSubmit={handleSubmit} className="space-y-4">
        <PasswordField
          id="reset-new-password"
          label="새 비밀번호"
          placeholder="최소 6자"
          autoComplete="new-password"
          value={password}
          onChange={setPassword}
          error={fieldErrors.password}
        />
        <PasswordField
          id="reset-confirm-password"
          label="새 비밀번호 확인"
          placeholder="비밀번호 재입력"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={setConfirmPassword}
          error={fieldErrors.confirmPassword}
        />
        {error && (
          <p role="alert" className="text-sm text-red-500">
            {error}
          </p>
        )}
        <Button
          type="submit"
          disabled={isLoading}
          className="w-full bg-blue-500 hover:bg-blue-600 text-white"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              변경 중...
            </>
          ) : (
            "비밀번호 변경"
          )}
        </Button>
      </form>
    </AuthCard>
  );
}
