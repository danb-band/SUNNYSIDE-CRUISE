const BASE = "http://internal.invalid";

/** 로그인 후 이동할 경로. 외부 사이트로 나가는 값이면 홈으로 보낸다. */
export function getSafeNextPath(next: string | null): string {
  if (!next?.startsWith("/")) return "/";

  try {
    // "//host", "/\host"처럼 브라우저가 외부 주소로 해석하는 값을 같은 규칙으로 걸러낸다.
    const url = new URL(next, BASE);
    if (url.origin !== BASE || url.pathname.startsWith("//")) return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}
