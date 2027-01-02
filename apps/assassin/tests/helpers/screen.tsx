import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Component, type ReactElement, type ReactNode, Suspense } from "react";
import type { OrgRole } from "@features/org/schema";
import { type Mock, onTestFinished } from "vitest";
import { OrgProvider } from "@/components/org/OrgProvider";
import { client, ORG } from "./queryCache";

// 사용하는 테스트 파일은 jsdom 환경이어야 한다.

// Radix의 팝오버가 쓰지만 jsdom에는 없다.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

/** 앱에는 error.tsx가 없으므로, 여기까지 온 오류는 화면 전체를 오류 페이지로 바꾼다. */
class AppCrash extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false };
  static getDerivedStateFromError = () => ({ crashed: true });
  render = () => (this.state.crashed ? "화면 전체 오류" : this.props.children);
}

/** 밴드 안의 화면을 그린다. update로 props가 바뀐 화면을 다시 그린다. */
export async function renderScreen(ui: ReactElement, role: OrgRole | null = "MEMBER") {
  const wrap = (content: ReactElement) => (
    <AppCrash>
      <QueryClientProvider client={client}>
        <OrgProvider orgId={ORG} role={role}>
          <Suspense fallback={null}>{content}</Suspense>
        </OrgProvider>
      </QueryClientProvider>
    </AppCrash>
  );
  const view = await act(async () => render(wrap(ui)));
  return {
    ...view,
    update: (next: ReactElement) => act(async () => view.rerender(wrap(next))),
  };
}

const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve));

/** 동작한 뒤, 응답을 받고 이어지는 화면 갱신(TanStack Query의 알림, React transition)까지 반영한다. */
export async function perform(action: () => unknown) {
  await act(async () => {
    action();
    await nextTick();
  });
  await act(nextTick);
}
/**
 * action의 응답을 미뤄 그 전의 화면을 확인하게 한다. 반환한 함수를 부르면 응답한다.
 * React는 진행 중인 transition을 함께 처리하므로, 끝내지 않으면 다음 테스트까지 멈춘다.
 */
export function delay(action: unknown, result?: unknown) {
  const response = Promise.withResolvers<unknown>();
  (action as Mock).mockReturnValue(response.promise);
  const respond = () => perform(() => response.resolve(result));
  onTestFinished(respond);
  return respond;
}

export const click = (element: Element) => perform(() => fireEvent.click(element));
export const type = (element: Element, value: string) =>
  perform(() => fireEvent.change(element, { target: { value } }));
export const press = (element: Element, key: string, options = {}) =>
  perform(() => fireEvent.keyDown(element, { key, ...options }));
export const button = (name: string | RegExp) =>
  screen.getByRole<HTMLButtonElement>("button", { name });
export const text = () => document.body.textContent;
export const valueOf = (element: Element) => (element as HTMLInputElement).value;
export const linkTo = (name: string | RegExp) =>
  screen.getByRole("link", { name }).getAttribute("href");

/** 이름 없이 아이콘만 있는 버튼 */
export const iconButtons = (icon: string) =>
  [...document.querySelectorAll(`button .lucide-${icon}`)].map(
    (svg) => svg.closest("button") as HTMLButtonElement,
  );

/** 실행하는 동안 아무도 처리하지 않은 Promise 오류를 반환한다. Vitest가 실패로 처리하지 않도록 대신 받는다. */
export async function unhandledRejection(run: () => Promise<void>) {
  const listeners = process.listeners("unhandledRejection");
  const errors: unknown[] = [];
  process.removeAllListeners("unhandledRejection");
  process.on("unhandledRejection", (error) => errors.push(error));
  try {
    await run();
  } finally {
    process.removeAllListeners("unhandledRejection");
    listeners.forEach((listener) => process.on("unhandledRejection", listener));
  }
  return errors;
}
