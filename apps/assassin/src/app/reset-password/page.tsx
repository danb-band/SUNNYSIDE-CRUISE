import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

interface ResetPasswordPageProps {
  searchParams: Promise<{ token_hash?: string | string[] }>;
}

async function ResetPasswordContent({ searchParams }: ResetPasswordPageProps) {
  const { token_hash: tokenHash } = await searchParams;

  return <ResetPasswordForm tokenHash={typeof tokenHash === "string" ? tokenHash : undefined} />;
}

export default function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  return (
    <Suspense fallback={null}>
      <ResetPasswordContent searchParams={searchParams} />
    </Suspense>
  );
}
