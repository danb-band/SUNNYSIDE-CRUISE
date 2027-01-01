import { act, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createBrowserSupabaseClient } from "@libs/supabase/client";
import {
  type CacheEffects,
  renderInOrg,
  resetQueryCacheAfterEach,
  trackCaches,
} from "./queryCache";

// 사용하는 테스트 파일에서 @libs/supabase/client를 vi.mock 해야 한다.

interface Payload {
  eventType?: "INSERT" | "UPDATE" | "DELETE";
  new?: Record<string, unknown>;
  old?: Record<string, unknown>;
}

interface Channel {
  name: string;
  config: { table: string; filter?: string };
  emit: (payload: Payload) => void;
}

/** 구독 중인 채널을 기록하는 가짜 Supabase 클라이언트를 연결하고, 그 채널 목록을 반환한다. */
export function mockRealtime() {
  const subscribed: Channel[] = [];
  vi.mocked(createBrowserSupabaseClient).mockReturnValue({
    channel: (name: string) => {
      const channel = {
        name,
        on: (_type: string, config: Channel["config"], emit: Channel["emit"]) =>
          Object.assign(channel, { config, emit }),
        subscribe: () => {
          subscribed.push(channel as unknown as Channel);
          return channel;
        },
      };
      return channel;
    },
    removeChannel: (channel: Channel) => {
      const index = subscribed.indexOf(channel);
      if (index === -1) throw new Error(`구독하지 않은 채널을 해제했다: ${channel.name}`);
      subscribed.splice(index, 1);
    },
  } as never);
  return subscribed;
}

interface SyncCase {
  name: string;
  useHook: () => void;
  channel: string;
  table: string;
  events: [name: string, payload: Payload, effects: CacheEffects][];
}

/** Realtime 훅의 공통 규칙: 구독 → 관련 이벤트만 캐시에 반영 → 화면을 떠나면 해제 */
export function describeRealtimeSync({ name, useHook, channel, table, events }: SyncCase) {
  describe(`${name} (${table})`, () => {
    let subscribed: Channel[];
    resetQueryCacheAfterEach();
    beforeEach(() => {
      subscribed = mockRealtime();
    });

    const render = async () => {
      const view = renderInOrg(useHook);
      await waitFor(() => expect(subscribed.map((c) => c.name)).toContain(channel));
      return view;
    };

    it.each(events)("%s", async (_name, payload, effects) => {
      await render();
      const getEffects = trackCaches();
      const target = subscribed.find((c) => c.name === channel)!;
      expect(target.config).toMatchObject({ event: "*", schema: "public", table });
      act(() => target.emit(payload));
      expect(getEffects()).toEqual(effects);
    });

    it("다시 그려도 구독을 유지하고, 화면을 떠나면 해제한다", async () => {
      const { rerender, unmount } = await render();
      const before = [...subscribed];
      rerender();
      expect(subscribed).toEqual(before);
      unmount();
      expect(subscribed).toEqual([]);
    });
  });
}
