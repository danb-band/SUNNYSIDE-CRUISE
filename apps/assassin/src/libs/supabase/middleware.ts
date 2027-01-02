import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";

export const updateSession = async (request: NextRequest) => {
  let supabaseResponse = NextResponse.next({ request });
  let sessionHeaders: Record<string, string> = {};

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => {
            supabaseResponse.cookies.set(name, value, options);
          });
          sessionHeaders = headers;
          Object.entries(headers).forEach(([key, value]) => {
            supabaseResponse.headers.set(key, value);
          });
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // 이번 요청에서 갱신된 세션 쿠키와, 그 응답이 캐시되지 않게 하는 헤더를 함께 옮긴다.
  const redirectTo = (path: string) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    const response = NextResponse.redirect(url, { headers: sessionHeaders });
    supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
    return response;
  };

  const { pathname } = request.nextUrl;
  const isAuthPage = pathname === "/login" || pathname === "/signup";
  // 로그인한 사용자도 비밀번호를 잊을 수 있으므로 isAuthPage와 달리 홈으로 보내지 않는다.
  const isPasswordPage = pathname === "/forgot-password" || pathname === "/reset-password";
  const isPublicPage = isAuthPage || isPasswordPage || pathname.startsWith("/invite/accept");

  if (!user && !isPublicPage) {
    return redirectTo("/login");
  }

  if (user && isAuthPage) {
    return redirectTo("/");
  }

  return supabaseResponse;
};
