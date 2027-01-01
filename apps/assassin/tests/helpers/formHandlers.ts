import { act, waitFor } from "@testing-library/react";
import { describe, expect, it, type Mock, vi } from "vitest";
import { renderInOrg, resetQueryCacheAfterEach } from "./queryCache";

interface Callbacks {
  onSuccess: (message: string) => void;
  onError: (error: string) => void;
}

interface Result {
  success: boolean;
  error?: string;
}

interface Handlers {
  formState: {
    formData: object;
    errors: object;
    isDirty: boolean;
    isSubmitting: boolean;
    canSubmit: boolean;
  };
  handleSubmit: () => Promise<Result>;
  isProcessing: boolean;
}

interface FormCase<T extends Handlers> {
  name: string;
  useHook: (callbacks: Callbacks) => T;
  /** 처음에 보여주는 값 */
  initial: object;
  /** 필드에 올바른 값과 잘못된 값을 입력한다. */
  field: string;
  enterValid: (handlers: T) => void;
  enterInvalid: (handlers: T) => void;
  /** 올바른 값으로 제출했을 때 호출해야 하는 action과 인자 */
  action: unknown;
  args: unknown[];
  /** action의 결과 */
  returns?: unknown;
  successMessage: string;
}

/** 폼을 가진 handlers 훅의 공통 규칙 */
export function describeForm<T extends Handlers>({
  name,
  useHook,
  initial,
  field,
  enterValid,
  enterInvalid,
  action,
  args,
  returns,
  successMessage,
}: FormCase<T>) {
  describe(name, () => {
    resetQueryCacheAfterEach();

    const render = () => {
      const callbacks = { onSuccess: vi.fn(), onError: vi.fn() };
      const { result } = renderInOrg(() => useHook(callbacks));
      const submit = () => act(() => result.current.handleSubmit());
      return { result, callbacks, submit };
    };

    it("잘못된 값을 입력하면 바로 오류를 보여주고 제출하지 않는다", async () => {
      const { result, callbacks, submit } = render();
      expect(result.current.formState).toMatchObject({ isDirty: false, formData: initial });
      expect(result.current.formState.errors).toEqual({});

      act(() => enterInvalid(result.current));

      expect(result.current.formState).toMatchObject({
        isDirty: true,
        canSubmit: false,
        errors: { [field]: expect.any(String) },
      });
      expect(await submit()).toEqual({ success: false });
      expect(result.current.formState.errors).toHaveProperty(field, expect.any(String));
      expect(action).not.toHaveBeenCalled();
      expect(callbacks.onSuccess).not.toHaveBeenCalled();
    });

    it("올바른 값으로 고치면 오류가 사라지고, 제출하면 저장한다", async () => {
      (action as Mock).mockResolvedValue(returns);
      const { result, callbacks, submit } = render();
      act(() => enterInvalid(result.current));
      act(() => enterValid(result.current));
      expect(result.current.formState.canSubmit).toBe(true);
      expect(result.current.formState.errors).toHaveProperty(field, undefined);

      expect(await submit()).toEqual({ success: true });

      expect((action as Mock).mock.calls).toEqual([args]);
      expect(callbacks.onSuccess.mock.calls).toEqual([[successMessage]]);
      expect(result.current.formState.isDirty).toBe(false);
      expect(result.current.formState.errors).toEqual({});
    });

    it("저장하는 동안에는 다시 제출할 수 없는 상태가 된다", async () => {
      const response = Promise.withResolvers<unknown>();
      (action as Mock).mockReturnValue(response.promise);
      const { result } = render();
      act(() => enterValid(result.current));

      let submitted!: Promise<Result>;
      await act(async () => {
        submitted = result.current.handleSubmit();
      });
      await waitFor(() => expect(result.current.isProcessing).toBe(true));
      expect(result.current.formState).toMatchObject({ isSubmitting: true, canSubmit: false });

      await act(async () => {
        response.resolve(returns);
        await submitted;
      });
      await waitFor(() => expect(result.current.isProcessing).toBe(false));
      expect(result.current.formState.isSubmitting).toBe(false);
    });

    // 폼이 오류를 처리하므로 onError는 불리지 않는다. 화면은 errors._root를 보여줘야 한다.
    it("[현재 동작: onError를 부르지 않음] 저장에 실패하면 입력을 유지하고 오류를 남긴다", async () => {
      (action as Mock).mockRejectedValue(new Error("저장 실패"));
      const { result, callbacks, submit } = render();
      act(() => enterValid(result.current));
      const { formData } = result.current.formState;

      expect(await submit()).toEqual({ success: false });

      expect(result.current.formState).toMatchObject({
        formData,
        errors: { _root: "저장 실패" },
        isDirty: true,
        canSubmit: true,
      });
      expect(callbacks.onSuccess).not.toHaveBeenCalled();
      expect(callbacks.onError).not.toHaveBeenCalled();

      (action as Mock).mockResolvedValue(returns);
      expect(await submit()).toEqual({ success: true });
      expect(result.current.formState.errors).toEqual({});
    });
  });
}

/** 입력하지 않은 폼을 제출하면 해당 필드에만 오류가 생기는지 확인한다. */
export async function expectSubmitErrors(useHook: () => Handlers, fields: string[]) {
  const { result } = renderInOrg(useHook);
  expect(result.current.formState.canSubmit).toBe(false);
  expect(await act(() => result.current.handleSubmit())).toEqual({ success: false });
  expect(Object.keys(result.current.formState.errors).sort()).toEqual([...fields].sort());
}

interface DeleteCase<T extends Handlers> {
  name: string;
  useHook: (callbacks: Callbacks) => T;
  run: (handlers: T) => Promise<Result>;
  action: unknown;
  args: unknown[];
  successMessage: string;
}

export function describeDelete<T extends Handlers>(deleteCase: DeleteCase<T>) {
  const { name, useHook, run, action, args, successMessage } = deleteCase;

  describe(name, () => {
    resetQueryCacheAfterEach();

    const remove = async () => {
      const callbacks = { onSuccess: vi.fn(), onError: vi.fn() };
      const { result } = renderInOrg(() => useHook(callbacks));
      return { callbacks, result: await act(() => run(result.current)) };
    };

    it("삭제하고 성공을 알린다", async () => {
      const { callbacks, result } = await remove();
      expect(result).toEqual({ success: true });
      expect((action as Mock).mock.calls).toEqual([args]);
      expect(callbacks.onSuccess.mock.calls).toEqual([[successMessage]]);
      expect(callbacks.onError).not.toHaveBeenCalled();
    });

    it("삭제하는 동안 처리 중으로 표시한다", async () => {
      (action as Mock).mockReturnValue(new Promise(() => {}));
      const { result } = renderInOrg(() => useHook({ onSuccess: vi.fn(), onError: vi.fn() }));
      act(() => void run(result.current));
      await waitFor(() => expect(result.current.isProcessing).toBe(true));
    });

    it("실패하면 이유를 알린다", async () => {
      (action as Mock).mockRejectedValue(new Error("삭제 실패"));
      const { callbacks, result } = await remove();
      expect(result).toEqual({ success: false, error: "삭제 실패" });
      expect(callbacks.onSuccess).not.toHaveBeenCalled();
      expect(callbacks.onError.mock.calls).toEqual([["삭제 실패"]]);
    });
  });
}
