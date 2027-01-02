"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { createBrowserSupabaseClient } from "@libs/supabase/client";
import { Button } from "@/components/ui/button";
import { PasswordField } from "./PasswordField";
import {
  getAuthErrorMessage,
  isSessionError,
  validateNewPassword,
  type NewPasswordErrors,
} from "./password";

interface FieldErrors extends NewPasswordErrors {
  currentPassword?: string;
}

export function ChangePasswordForm() {
  const [formKey, setFormKey] = useState(0);

  // 다른 화면으로 가도 Next.js가 이 화면의 상태를 유지하므로, 나갈 때 입력한 비밀번호를 지운다.
  useEffect(() => () => setFormKey((key) => key + 1), []);

  return <ChangePasswordFormContent key={formKey} />;
}

function ChangePasswordFormContent() {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const changePassword = async () => {
    const { auth } = createBrowserSupabaseClient();
    const { error } = await auth.updateUser({ current_password: currentPassword, password });

    if (error) {
      // 서버 코드 중 SDK 타입에 아직 없는 값이 있어 문자열로 비교한다.
      const code: string | undefined = error.code;
      if (isSessionError(error)) router.push("/login");
      else if (code === "current_password_invalid") {
        setFieldErrors({ currentPassword: "현재 비밀번호가 올바르지 않습니다" });
      } else if (code === "same_password") {
        setFieldErrors({ password: "현재 비밀번호와 다른 비밀번호를 입력해주세요" });
      } else setError(getAuthErrorMessage(error));
      return;
    }

    const { error: signOutError } = await auth.signOut({ scope: "others" });
    setCurrentPassword("");
    setPassword("");
    setConfirmPassword("");
    setSuccessMessage(
      signOutError
        ? "비밀번호를 변경했어요. 다른 기기는 로그아웃하지 못했을 수 있어요."
        : "비밀번호를 변경하고 다른 기기에서 로그아웃했어요.",
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMessage("");
    const errors = validateNewPassword(password, confirmPassword);
    setFieldErrors(errors);
    if (errors.password || errors.confirmPassword) return;

    setIsLoading(true);
    await changePassword();
    setIsLoading(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="w-full px-3 sm:px-6 lg:px-8 py-4 sm:py-6">
        <div className="bg-white dark:bg-slate-900 rounded-lg shadow-sm border border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 p-4 sm:p-6 border-b border-slate-200 dark:border-slate-800">
            <Button
              asChild
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-slate-500 hover:text-slate-900 dark:hover:text-slate-50 flex-shrink-0"
            >
              <Link href="/profile" aria-label="프로필로 돌아가기">
                <ArrowLeft className="h-4 w-4" />
              </Link>
            </Button>
            <div className="min-w-0">
              <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                비밀번호 변경
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                변경하면 다른 기기에서 로그아웃됩니다
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="max-w-lg space-y-4 p-4 sm:p-6">
            <div className="space-y-2">
              <PasswordField
                id="change-current-password"
                label="현재 비밀번호"
                autoComplete="current-password"
                value={currentPassword}
                onChange={setCurrentPassword}
                error={fieldErrors.currentPassword}
              />
              <Link
                href="/forgot-password"
                className="inline-block text-sm text-blue-500 hover:text-blue-600"
              >
                현재 비밀번호를 잊으셨나요?
              </Link>
            </div>
            <PasswordField
              id="change-new-password"
              label="새 비밀번호"
              placeholder="최소 6자"
              autoComplete="new-password"
              value={password}
              onChange={setPassword}
              error={fieldErrors.password}
            />
            <PasswordField
              id="change-confirm-password"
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
            {successMessage && (
              <p role="status" className="text-sm text-green-600">
                {successMessage}
              </p>
            )}
            <Button
              type="submit"
              disabled={isLoading}
              className="bg-blue-500 hover:bg-blue-600 text-white"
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
        </div>
      </div>
    </div>
  );
}
