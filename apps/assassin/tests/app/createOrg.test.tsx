// @vitest-environment jsdom
import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { createOrgAction } from "@features/org/actions";
import CreateOrgPage from "@/app/org/create/page";
import { resetQueryCacheAfterEach } from "../helpers/queryCache";
import { button, click, renderScreen, text, type, valueOf } from "../helpers/screen";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@features/org/actions", () => ({ createOrgAction: vi.fn() }));

resetQueryCacheAfterEach();

const fill = async (slug: string) => {
  await renderScreen(<CreateOrgPage />, null);
  await type(screen.getByLabelText("밴드 이름"), "밴드");
  await type(screen.getByLabelText("슬러그"), slug);
};

it("밴드를 만들면 그 밴드로 이동한다", async () => {
  vi.mocked(createOrgAction).mockResolvedValue({ success: true, slug: "my-band-1" } as never);
  await fill("my-band-1");
  await click(button("밴드 만들기"));
  expect(vi.mocked(createOrgAction).mock.calls).toEqual([[{ name: "밴드", slug: "my-band-1" }]]);
  expect(router.replace.mock.calls).toEqual([["/org/my-band-1/season"]]);
});

it.each(["Band", "my band", "밴드", "my_band"])("슬러그가 '%s'면 만들 수 없다", async (slug) => {
  await fill(slug);
  expect(text()).toContain("소문자, 숫자, 하이픈만 사용할 수 있습니다.");
  expect(button("밴드 만들기").disabled).toBe(true);
});

it("만들지 못하면 이유를 보여주고 입력을 유지한다", async () => {
  vi.mocked(createOrgAction).mockResolvedValue({ success: false, error: "이미 쓰는 슬러그" });
  await fill("band");
  await click(button("밴드 만들기"));
  expect(text()).toContain("이미 쓰는 슬러그");
  expect(valueOf(screen.getByLabelText("슬러그"))).toBe("band");
  expect(button("밴드 만들기").disabled).toBe(false);
  expect(router.replace).not.toHaveBeenCalled();
});
