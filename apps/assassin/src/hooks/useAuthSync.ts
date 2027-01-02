import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getSafeNextPath } from "@libs/utils/nextPath";

export const AUTH_BROADCAST_CHANNEL = "auth";

export function useAuthSync() {
  const router = useRouter();

  useEffect(() => {
    const channel = new BroadcastChannel(AUTH_BROADCAST_CHANNEL);
    channel.onmessage = (e: MessageEvent<{ event: string }>) => {
      if (e.data.event === "SIGNED_OUT") router.push("/login");
      // 로그인한 탭도 이 메시지를 받으므로, 로그인 화면과 같은 곳으로 보내야 한다.
      if (e.data.event === "SIGNED_IN" && window.location.pathname === "/login") {
        router.push(getSafeNextPath(new URLSearchParams(window.location.search).get("next")));
      }
    };
    return () => channel.close();
  }, [router]);
}
