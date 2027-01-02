import { useCallback, useMemo } from "react";
import type { Song } from "../schema";
import type { SongFormData } from "./useSongForm";
import { useSongsBySeason } from "../queries/useSongsBySeason";
import { createSongSortOrderHelpers } from "../utils/songSortOrderHelpers";

export const useSongLogic = (seasonId: string) => {
  const { data: songs = [] } = useSongsBySeason(seasonId);

  const { sortedSongs } = useMemo(() => createSongSortOrderHelpers(songs), [songs]);

  const isNameExists = useCallback(
    (name: string, excludeId?: string): boolean => {
      return songs.some(
        (song) => song.name.toLowerCase() === name.toLowerCase() && song.id !== excludeId,
      );
    },
    [songs],
  );

  /** 저장할 수 없는 이유를 입력칸별로 반환한다. */
  const validateSongData = useCallback(
    (data: SongFormData, excludeId?: string) => {
      const errors: Partial<Record<keyof SongFormData, string>> = {};

      const trimmedName = data.name.trim();
      if (!trimmedName) {
        errors.name = "곡명을 입력해주세요.";
      } else if (trimmedName !== data.name) {
        errors.name = "곡명의 앞뒤 공백을 지워주세요.";
      } else if (isNameExists(data.name, excludeId)) {
        errors.name = "같은 시즌에 이름이 같은 곡이 있습니다.";
      }

      const trimmedArtist = data.artist.trim();
      if (!trimmedArtist) {
        errors.artist = "아티스트를 입력해주세요.";
      } else if (trimmedArtist !== data.artist) {
        errors.artist = "아티스트의 앞뒤 공백을 지워주세요.";
      }

      if (Number(data.sortOrder) < 0) {
        errors.sortOrder = "순서는 0 이상이어야 합니다.";
      }

      // YouTube URL validation
      try {
        const url = new URL(data.youtubeUrl);
        if (!url.hostname.includes("youtube.com") && !url.hostname.includes("youtu.be")) {
          errors.youtubeUrl = "유튜브 주소를 입력해주세요.";
        }
      } catch {
        errors.youtubeUrl = "유튜브 주소를 입력해주세요.";
      }

      return {
        isValid: Object.keys(errors).length === 0,
        errors,
      };
    },
    [isNameExists],
  );

  const reorderSongs = useCallback(
    (fromId: string, toPosition: number): Song[] => {
      const reordered = [...songs];
      const fromIndex = reordered.findIndex((s) => s.id === fromId);

      if (fromIndex === -1) return songs;

      const [movedSong] = reordered.splice(fromIndex, 1);
      reordered.splice(toPosition, 0, movedSong);

      return reordered.map((song, index) => ({
        ...song,
        sortOrder: index + 1,
      }));
    },
    [songs],
  );

  return {
    isNameExists,
    validateSongData,
    reorderSongs,

    songs: sortedSongs,
  };
};
