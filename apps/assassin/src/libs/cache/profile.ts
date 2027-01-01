import { cacheTag, updateTag } from "next/cache";

export const PROFILE_CACHE_TAG = "profile";

/** "use cache" 함수 안에서 호출한다. 이 중 누가 프로필을 바꿔도 캐시가 무효화된다. */
export const cacheTagProfiles = (userIds: string[]) => {
  cacheTag(...new Set(userIds.map((userId) => `${PROFILE_CACHE_TAG}-${userId}`)));
};

export const revalidateProfile = (userId: string) => {
  updateTag(`${PROFILE_CACHE_TAG}-${userId}`);
};
