"use client";

import { useCallback, useMemo, useState } from "react";
import { DragEndEvent, DragStartEvent, MouseSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import { useQueryClient } from "@tanstack/react-query";
import type { Song, SongUpdatePayload } from "../schema";
import { songKeys } from "../queries/keys";
import { useUpdateSong } from "../mutations/useUpdateSong";
import { createSongSortOrderHelpers } from "../utils/songSortOrderHelpers";
import { useOrgId } from "@/components/org/OrgProvider";

const SEASON_DROPPABLE_PREFIX = "season:";
const SORT_ORDER_GAP = 100;

export const getSeasonDroppableId = (seasonId: string) => `${SEASON_DROPPABLE_PREFIX}${seasonId}`;

const isSeasonDroppableId = (id: string) => id.startsWith(SEASON_DROPPABLE_PREFIX);

const getSeasonIdFromDroppableId = (id: string) =>
  isSeasonDroppableId(id) ? id.slice(SEASON_DROPPABLE_PREFIX.length) : null;

/** 사이에 넣을 순서가 없을 때 시즌 전체의 순서를 일정한 간격으로 다시 매긴다. */
const rebalance = (songs: Song[]) =>
  songs.map((song, index) => ({ ...song, sortOrder: (index + 1) * SORT_ORDER_GAP }));

interface UseSongDragDropOptions {
  seasonIds: string[];
}

export const useSongDragDrop = ({ seasonIds }: UseSongDragDropOptions) => {
  const queryClient = useQueryClient();
  const orgId = useOrgId();
  const updateSong = useUpdateSong();
  const [activeSongId, setActiveSongId] = useState<string | null>(null);
  const [isSaveFailed, setIsSaveFailed] = useState(false);

  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: {
        distance: 4,
      },
    }),
  );

  const getSeasonSongs = useCallback(
    (seasonId: string) =>
      queryClient.getQueryData<Song[]>(songKeys.bySeason(orgId, seasonId)) ?? [],
    [orgId, queryClient],
  );

  const findSongById = useCallback(
    (songId: string) => {
      const fromDetail = queryClient.getQueryData<Song>(songKeys.detail(orgId, songId));
      if (fromDetail) return fromDetail;

      for (const seasonId of seasonIds) {
        const songs = getSeasonSongs(seasonId);
        const found = songs.find((song) => song.id === songId);
        if (found) return found;
      }

      return null;
    },
    [getSeasonSongs, orgId, queryClient, seasonIds],
  );

  const findSeasonIdBySongId = useCallback(
    (songId: string) => {
      for (const seasonId of seasonIds) {
        const songs = getSeasonSongs(seasonId);
        if (songs.some((song) => song.id === songId)) return seasonId;
      }

      return null;
    },
    [getSeasonSongs, seasonIds],
  );

  const activeSong = useMemo(
    () => (activeSongId ? findSongById(activeSongId) : null),
    [activeSongId, findSongById],
  );

  const updateSeasonSongs = useCallback(
    (seasonId: string, updater: (songs: Song[]) => Song[]) => {
      queryClient.setQueryData(songKeys.bySeason(orgId, seasonId), (prev: Song[] | undefined) => {
        return updater(prev ?? []);
      });
    },
    [orgId, queryClient],
  );

  const updateSongDetail = useCallback(
    (songId: string, data: Partial<Song>) => {
      queryClient.setQueryData(songKeys.detail(orgId, songId), (prev: Song | undefined) => {
        if (!prev) return prev;
        return {
          ...prev,
          ...data,
        };
      });
    },
    [orgId, queryClient],
  );

  /** 옮긴 결과를 화면에 먼저 반영하고 저장한다. 하나라도 실패하면 되돌리고 서버의 값을 다시 불러온다. */
  const saveMove = useCallback(
    async (
      nextLists: Record<string, Song[]>,
      changes: { id: string; data: SongUpdatePayload }[],
    ) => {
      const keys = [
        ...Object.keys(nextLists).map((seasonId) => songKeys.bySeason(orgId, seasonId)),
        ...changes.map(({ id }) => songKeys.detail(orgId, id)),
      ];
      const previous = keys.map((key) => [key, queryClient.getQueryData(key)] as const);

      setIsSaveFailed(false);
      Object.entries(nextLists).forEach(([seasonId, songs]) =>
        updateSeasonSongs(seasonId, () => songs),
      );
      changes.forEach(({ id, data }) => updateSongDetail(id, data));

      const results = await Promise.allSettled(
        changes.map((change) => updateSong.mutateAsync(change)),
      );
      if (results.every((result) => result.status === "fulfilled")) return;

      setIsSaveFailed(true);
      previous.forEach(([key, data]) => queryClient.setQueryData(key, data));
      await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
    },
    [orgId, queryClient, updateSeasonSongs, updateSong, updateSongDetail],
  );

  const needsRebalance = useCallback(
    (songs: Song[], proposedSortOrder: number, activeId: string) => {
      const existingOrders = new Set(
        songs.filter((song) => song.id !== activeId).map((song) => Number(song.sortOrder)),
      );

      return existingOrders.has(proposedSortOrder);
    },
    [],
  );

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveSongId(String(event.active.id));
  }, []);

  const handleDragCancel = useCallback(() => {
    setActiveSongId(null);
  }, []);

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      const { active, over } = event;
      setActiveSongId(null);

      if (!over) return;

      const activeId = String(active.id);
      const overId = String(over.id);
      const fromSeasonId = findSeasonIdBySongId(activeId);

      if (!fromSeasonId) return;

      const targetSeasonId = getSeasonIdFromDroppableId(overId) ?? findSeasonIdBySongId(overId);

      if (!targetSeasonId) return;

      const fromSongs = getSeasonSongs(fromSeasonId);

      if (fromSeasonId === targetSeasonId) {
        const { sortedSongs, getSortOrderBetween } = createSongSortOrderHelpers(fromSongs);
        const activeIndex = sortedSongs.findIndex((song) => song.id === activeId);

        const targetIndex = (() => {
          if (isSeasonDroppableId(overId)) {
            return sortedSongs.length - 1;
          }

          return sortedSongs.findIndex((song) => song.id === overId);
        })();

        if (activeIndex === -1 || targetIndex === -1 || activeIndex === targetIndex) {
          return;
        }

        const nextOrder = arrayMove(sortedSongs, activeIndex, targetIndex);
        const newIndex = nextOrder.findIndex((song) => song.id === activeId);
        const beforeId = nextOrder[newIndex - 1]?.id ?? null;
        const afterId = nextOrder[newIndex + 1]?.id ?? null;
        const sortOrder = getSortOrderBetween(beforeId, afterId);

        if (needsRebalance(sortedSongs, sortOrder, activeId)) {
          const rebalanced = rebalance(nextOrder);
          await saveMove(
            { [fromSeasonId]: rebalanced },
            rebalanced.map((song) => ({ id: song.id, data: { sortOrder: song.sortOrder } })),
          );
          return;
        }

        await saveMove(
          {
            [fromSeasonId]: nextOrder.map((song) =>
              song.id === activeId ? { ...song, sortOrder } : song,
            ),
          },
          [{ id: activeId, data: { sortOrder } }],
        );
        return;
      }

      const targetSongs = getSeasonSongs(targetSeasonId);
      const { sortedSongs: targetSortedSongs, getSortOrderBetween } =
        createSongSortOrderHelpers(targetSongs);

      const activeSongData = findSongById(activeId);

      if (!activeSongData) return;

      const [beforeId, afterId] = (() => {
        if (isSeasonDroppableId(overId)) {
          return [targetSortedSongs[targetSortedSongs.length - 1]?.id ?? null, null] as const;
        }

        const overIndex = targetSortedSongs.findIndex((song) => song.id === overId);
        if (overIndex === -1) return [null, null] as const;

        return [targetSortedSongs[overIndex - 1]?.id ?? null, targetSortedSongs[overIndex]?.id];
      })();

      const sortOrder = getSortOrderBetween(beforeId, afterId);
      const movedSong: Song = {
        ...activeSongData,
        seasonId: targetSeasonId,
        sortOrder,
      };
      const nextTargetOrder = (() => {
        if (isSeasonDroppableId(overId)) {
          return [...targetSortedSongs, movedSong];
        }

        const overIndex = targetSortedSongs.findIndex((song) => song.id === overId);
        if (overIndex === -1) return [...targetSortedSongs, movedSong];

        const next = [...targetSortedSongs];
        next.splice(overIndex, 0, movedSong);
        return next;
      })();

      const nextFromSongs = fromSongs.filter((song) => song.id !== activeId);

      if (needsRebalance(targetSortedSongs, sortOrder, activeId)) {
        const rebalanced = rebalance(nextTargetOrder);
        await saveMove(
          { [fromSeasonId]: nextFromSongs, [targetSeasonId]: rebalanced },
          rebalanced.map((song) => ({
            id: song.id,
            data: {
              ...(song.id === activeId && { seasonId: targetSeasonId }),
              sortOrder: song.sortOrder,
            },
          })),
        );
        return;
      }

      await saveMove({ [fromSeasonId]: nextFromSongs, [targetSeasonId]: nextTargetOrder }, [
        { id: activeId, data: { seasonId: targetSeasonId, sortOrder } },
      ]);
    },
    [findSeasonIdBySongId, findSongById, getSeasonSongs, needsRebalance, saveMove],
  );

  return {
    sensors,
    activeSong,
    isSaveFailed,
    handleDragStart,
    handleDragCancel,
    handleDragEnd,
  };
};
