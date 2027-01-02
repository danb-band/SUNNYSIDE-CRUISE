import { Suspense } from "react";
import { createServerSupabaseClient } from "@libs/supabase/server";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";

async function ForgotPasswordContent() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return <ForgotPasswordForm key={user?.email} userEmail={user?.email} />;
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ForgotPasswordContent />
    </Suspense>
  );
}
