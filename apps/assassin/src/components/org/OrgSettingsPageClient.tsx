"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AppNav } from "@/components/navigation/AppNav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { useRealtimeOrgSync } from "@/features/org/hooks/useRealtimeOrgSync";
import { useOrgBySlug } from "@/features/org/queries/useOrgBySlug";
import { useOrgRole } from "@/components/org/OrgProvider";
import { useUpdateOrg } from "@/features/org/mutations/useUpdateOrg";
import { DeleteOrgButton } from "@/components/org/DeleteOrgButton";
import { LeaveOrgButton } from "@/components/org/LeaveOrgButton";

interface OrgSettingsPageClientProps {
  orgSlug: string;
}

export function OrgSettingsPageClient({ orgSlug }: OrgSettingsPageClientProps) {
  const { data: org } = useOrgBySlug(orgSlug);
  const [editedName, setEditedName] = useState<string | null>(null);
  const name = editedName ?? org.name;
  const updateOrgMutation = useUpdateOrg();
  const role = useOrgRole();
  const isOwner = role === "OWNER";
  useRealtimeOrgSync(org.id);

  const isSameName = name.trim() === org.name;
  const [savedFeedback, setSavedFeedback] = useState(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const nextName = name.trim();
    if (!nextName || nextName === org.name) return;

    updateOrgMutation.mutate(
      { orgId: org.id, data: { name: nextName } },
      {
        onSuccess: () => {
          setEditedName(null);
          setSavedFeedback(true);
          savedTimerRef.current = setTimeout(() => setSavedFeedback(false), 2000);
        },
      },
    );
  };

  return (
    <div className="h-screen bg-slate-50 dark:bg-slate-950 overflow-hidden">
      <div className="w-full px-3 sm:px-6 lg:px-8 py-4 sm:py-6 h-full">
        <div className="bg-white dark:bg-slate-900 rounded-lg p-4 sm:p-6 shadow-sm border border-slate-200 dark:border-slate-800 h-full flex flex-col min-h-0 overflow-y-auto">
          <AppNav />

          <div className="max-w-lg flex flex-col gap-8 pt-4">
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-50">설정</h1>

            {!isOwner && (
              <section className="flex flex-col gap-4">
                <h2 className="text-xs font-medium text-red-500 uppercase tracking-wider">주의</h2>
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-50">
                      밴드 나가기
                    </p>
                    <p className="text-sm text-muted-foreground mt-0.5">
                      밴드에서 나가면 더 이상 접근할 수 없습니다.
                    </p>
                  </div>
                  <LeaveOrgButton orgId={org.id} />
                </div>
              </section>
            )}

            {isOwner && (
              <>
                <section className="flex flex-col gap-4">
                  <h2 className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    일반
                  </h2>
                  <form onSubmit={handleSubmit} className="flex flex-col gap-1.5">
                    <Label htmlFor="name" className="text-slate-700 dark:text-slate-300">
                      밴드 이름
                    </Label>
                    <div className="flex gap-2">
                      <Input
                        id="name"
                        name="name"
                        type="text"
                        required
                        maxLength={100}
                        value={name}
                        onChange={(e) => setEditedName(e.target.value)}
                        className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700"
                      />
                      <Button
                        type="submit"
                        disabled={isSameName || updateOrgMutation.isPending}
                        className="bg-blue-500 hover:bg-blue-600 text-white"
                      >
                        {updateOrgMutation.isPending
                          ? "저장 중..."
                          : savedFeedback
                            ? "저장됨 ✓"
                            : "저장"}
                      </Button>
                    </div>
                    {updateOrgMutation.isError && (
                      <p className="text-sm text-red-500">
                        밴드 이름을 저장하지 못했습니다. 다시 시도해주세요.
                      </p>
                    )}
                  </form>
                </section>

                <Separator />

                <section className="flex flex-col gap-4">
                  <h2 className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    멤버
                  </h2>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-50">
                        멤버 관리
                      </p>
                      <p className="text-sm text-muted-foreground mt-0.5">
                        멤버 초대, 재발송, 제거를 관리합니다.
                      </p>
                    </div>
                    <Button asChild className="bg-blue-500 hover:bg-blue-600 text-white">
                      <Link href={`/org/${orgSlug}/settings/members`}>멤버 설정으로 이동</Link>
                    </Button>
                  </div>
                </section>

                <Separator />

                <section className="flex flex-col gap-4">
                  <h2 className="text-xs font-medium text-red-500 uppercase tracking-wider">
                    주의
                  </h2>
                  <div className="rounded-lg border border-red-200 dark:border-red-900/60 p-4 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-50">
                        밴드 삭제
                      </p>
                      <p className="text-sm text-muted-foreground mt-0.5">
                        삭제하면 모든 데이터가 영구적으로 제거됩니다.
                      </p>
                    </div>
                    <DeleteOrgButton orgId={org.id} orgName={org.name} />
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
