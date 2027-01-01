"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { createMemorySupabaseClient } from "@libs/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthCard } from "./AuthCard";
import { getAuthErrorMessage } from "./password";

const RESEND_COOLDOWN_SECONDS = 60;

interface ForgotPasswordFormProps {
  /** 로그인한 사용자의 이메일. 로그인하지 않았으면 없다. */
  userEmail?: string;
}

export function ForgotPasswordForm({ userEmail }: ForgotPasswordFormProps) {
  const [email, setEmail] = useState(userEmail ?? "");
  const [isSent, setIsSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  // 메일 앱에 다녀오는 동안 타이머가 멈출 수 있으므로, 남은 시간은 현재 시각으로 계산한다.
  const resendAt = useRef(0);
  const isCoolingDown = cooldown > 0;

  useEffect(() => {
    if (!isCoolingDown) return;
    const timer = setInterval(() => {
      setCooldown(Math.max(0, Math.ceil((resendAt.current - Date.now()) / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, [isCoolingDown]);

  const sendEmail = async () => {
    setError("");
    setIsLoading(true);
    const { error } = await createMemorySupabaseClient().auth.resetPasswordForEmail(email);
    setIsLoading(false);

    if (error) {
      setError(getAuthErrorMessage(error));
      return;
    }
    setIsSent(true);
    resendAt.current = Date.now() + RESEND_COOLDOWN_SECONDS * 1000;
    setCooldown(RESEND_COOLDOWN_SECONDS);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendEmail();
  };

  const handleEditEmail = () => {
    setIsSent(false);
    setCooldown(0);
    setError("");
  };

  const errorMessage = error && (
    <p role="alert" className="text-sm text-red-500">
      {error}
    </p>
  );

  const backLink = (
    <p className="mt-4 text-center text-sm">
      <Link
        href={userEmail ? "/profile/password" : "/login"}
        className="text-blue-500 hover:text-blue-600 font-medium"
      >
        {userEmail ? "비밀번호 변경으로 돌아가기" : "로그인으로 돌아가기"}
      </Link>
    </p>
  );

  if (isSent) {
    return (
      <AuthCard
        title="메일을 확인해주세요"
        description={`${email}로 가입된 계정이 있다면 재설정 링크를 보냈어요. 메일이 없으면 스팸함도 확인해주세요.`}
      >
        <div className="space-y-2">
          {errorMessage}
          <Button
            type="button"
            variant="outline"
            onClick={sendEmail}
            disabled={isLoading || isCoolingDown}
            className="w-full border-slate-200 dark:border-slate-700"
          >
            {isCoolingDown ? `다시 보내기 (${cooldown}초)` : "다시 보내기"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={handleEditEmail}
            disabled={isLoading}
            className="w-full"
          >
            이메일 다시 입력
          </Button>
        </div>
        {backLink}
      </AuthCard>
    );
  }

  return (
    <AuthCard title="비밀번호 찾기" description="가입한 이메일로 재설정 링크를 보내드려요">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="forgot-email" className="text-slate-700 dark:text-slate-300">
            이메일
          </Label>
          <Input
            id="forgot-email"
            type="email"
            autoComplete="email"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700"
          />
        </div>
        {errorMessage}
        <Button
          type="submit"
          disabled={isLoading}
          className="w-full bg-blue-500 hover:bg-blue-600 text-white"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              보내는 중...
            </>
          ) : (
            "재설정 메일 받기"
          )}
        </Button>
      </form>
      {backLink}
    </AuthCard>
  );
}
