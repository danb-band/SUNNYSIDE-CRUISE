# 코드 컨벤션

앞으로 지킬 기준이다. 배경은 [architecture-intent.md](./architecture-intent.md)에 있다.

- 기존 코드가 이 문서와 다르면 **문서가 맞다.** 어긋난 코드를 새 코드의 본보기로 삼지 않는다.
- 단, 작업 범위 밖의 위반은 함께 고치지 말고 알린다.
- 규칙을 바꿔야 하면 코드에서 예외를 만들기 전에 이 문서를 먼저 바꾼다.
- 파일 구조와 계층 흐름은 `player`를 참고한다. 단, 생성 입력 검증과 캐시 무효화는 기존 코드가 아니라 아래 규칙을 따른다. `org`는 예외가 많으므로 본보기로 쓰지 않는다.

## 1. feature 구조

```
src/features/<feature>/
├── schema.ts  repository.ts  service.ts  actions.ts
├── queries/    keys.ts, use<Name>.ts
├── mutations/  use<Verb><Entity>.ts
└── hooks/      use<Entity>Form / Handlers / Logic, useRealtime<Entity>Sync
```

필요 없는 계층은 만들지 않는다. UI는 `src/components/<domain>/`에 둔다.

### 허용되는 의존

| 위치 | 사용 가능 | 금지 |
|---|---|---|
| `components/`, client page | feature의 `hooks/`, `schema` 타입 | `queries/`, `mutations/`, `actions`, `service`, `repository` |
| 서버 page/layout | `service`, 읽기 action, `queries/keys` | `repository`, `prisma` |
| `hooks/` | `queries/`, `mutations/`, 다른 feature의 hook, Realtime용 Supabase 클라이언트 | `actions`, `service`, `repository` |
| `queries/`, `mutations/` | `actions`, `keys` | `service`, `repository` |
| `actions.ts` | `service`, `libs` | `repository`, `prisma` |
| `service.ts` | `repository`, 다른 feature의 `service`/`repository`, `prisma.$transaction` | `prisma.<model>` 직접 호출 |
| `repository.ts` | `prisma` | `service` |

인증 화면과 로그아웃만 컴포넌트에서 `supabase.auth`를 직접 쓸 수 있다.

## 2. 서버 계층

### schema
- `create<Entity>Schema`(입력) → `.partial()`로 `update<Entity>Schema` → `.extend()`로 `<entity>Schema`(DB 응답).
- 타입은 `z.infer`로 만든다. 이름은 `<Entity>Payload`, `<Entity>UpdatePayload`, `<Entity>`.

### repository
- 함수들을 `<Entity>Repository` 객체로 묶어 default export 한다.
- 조회·수정·삭제 조건에 `orgId`를 포함한다. 생성은 부모가 해당 org에 속하는지 확인한다.
- 트랜잭션에 참여하는 함수는 마지막 인자로 `tx?: TransactionClient`를 받는다.
- `deletedAt`이 있는 모델은 조회할 때 `deletedAt: null`을 건다. 삭제 함수는 `softDelete*`와 `hardDelete*`로 구분한다.

### service
순서는 항상 **권한 → 입력 검증 → 대상 확인 → 저장 → 출력 검증**이다.

```ts
const createPlayer = async (input: PlayerPayload, orgId: string, actorUserId: string) => {
  await assertOrgMember(actorUserId, orgId);

  const parsedInput = createPlayerSchema.safeParse(input);
  if (!parsedInput.success) throw new Error("Invalid player input");

  await assertOrgMember(parsedInput.data.userId, orgId);

  const result = await PlayerRepository.createPlayer(parsedInput.data, orgId);
  const parsed = playerSchema.safeParse(result);
  if (!parsed.success) throw new Error("Invalid player response from DB");
  return parsed.data;
};
```

- 생성과 수정 **모두** 저장 전에 입력을 검증한다.
- OWNER 전용 작업은 `assertOrgMember(userId, orgId, "OWNER")`를 쓴다.
- 여러 테이블을 바꾸면 service가 `prisma.$transaction`을 열고 repository에 `tx`를 넘긴다.
- 밴드 가입 전 흐름(초대 조회·수락 등)은 멤버십 대신 초대 대상 이메일로 권한을 확인한다.

### actions
- 파일 맨 위에 `"use server"`, 이름은 `<verb><Entity>Action`.
- 모든 action은 `getCurrentUser()`(`@libs/supabase/auth`)로 인증한다. 행위자의 `userId`는 클라이언트에서 받지 않는다. 파트를 배정할 멤버처럼 **대상**인 `userId`는 받을 수 있다.
  - 예외: 로그인 전에도 호출할 수 있는 초대 조회(`getInvitationInfoAction`, `getPendingInvitationsForUserAction`)는 로그인하지 않아도 실패하지 않는다. 다른 예외가 필요하면 여기에 먼저 적는다.
- 인증 → service 호출 → 캐시 무효화만 한다. 도메인 규칙은 service에 둔다.
- 기본은 실패 시 throw다. 사용자에게 구체적인 실패 이유를 보여줘야 하면 `{ success: true, ... } | { success: false, error: string }`을 반환한다. 프로덕션에서는 throw한 메시지가 클라이언트에 그대로 전달되지 않는다.

## 3. 캐시

### 서버 캐시
- `revalidatePath`나 `updateTag`를 직접 부르지 않고 `src/libs/cache/*`의 `revalidate*` 함수를 쓴다.
- `"use cache"` 함수 안에서는 쿠키를 읽지 않는다. 밖에서 params와 사용자를 구한 뒤 `orgId`, `userId`를 넘기고, 안에서는 action이 아닌 service를 호출한다.
- 캐시 함수는 **읽는 모든 데이터**의 태그를 달고, mutation은 **그 데이터를 담은 모든 태그**를 무효화한다.

| 변경 | 무효화 |
|---|---|
| 시즌 | `revalidateSeasonBoard(orgId)` |
| 곡, 파트, 좋아요 | `revalidateSeasonBoard(orgId)` + `revalidateSongDetail(songId)` |
| 댓글 | `revalidateSongDetail(songId)` |
| 일정, 참석 여부 | `revalidateCalendar(orgId)` |
| 멤버, 권한, 초대(생성·취소·수락), 탈퇴 | `revalidateOrgMembers(orgId)` |
| 프로필 | `revalidateProfile(userId)`. 프로필을 담는 캐시에는 해당 태그를 단다 |

캐시 함수나 태그를 추가하면 이 표도 갱신한다.

### 클라이언트 캐시
- 쿼리 키는 `queries/keys.ts`에만 정의하고 `as const`를 붙인다. org 데이터의 키에는 `orgId`를 넣는다.
- 상위 키는 하위 키의 **실제 prefix**여야 한다. 아니면 상위 키로 무효화해도 아무 쿼리도 갱신되지 않는다.

```ts
export const songKeys = {
  all: ["songs"] as const,
  org: (orgId: string) => [...songKeys.all, { orgId }] as const,
  bySeason: (orgId: string, seasonId: string) =>
    [...songKeys.org(orgId), "bySeason", { seasonId }] as const,
};
```

- `staleTime`은 `getQueryClient`의 전역값(60초)을 쓴다. 다른 값이 필요할 때만 개별 지정하고 이유를 적는다.
- 첫 화면에 필요하고 서버에서 prefetch한 데이터는 `useSuspenseQuery`, 나중에 또는 조건부로 불러오는 데이터는 `useQuery`를 쓴다.
- mutation은 `onSuccess`에서 `setQueryData` 또는 `invalidateQueries`로 관련 쿼리를 갱신한다. 낙관적 업데이트를 하면 `onError` 롤백도 작성한다.

## 4. 클라이언트

### 훅
| 훅 | 역할 |
|---|---|
| `use<Entity>Form` | 폼 값, 검증, 제출 상태 |
| `use<Entity>Handlers` | mutation 실행과 성공/실패 콜백 |
| `use<Entity>Logic` | 조회 데이터와 파생 상태 |
| `useRealtime<Entity>Sync` | DB 변경 구독 후 쿼리 갱신 |

`orgId`는 `useOrgId()`, 권한은 `useOrgRole()`로 읽는다. 화면에서 버튼을 숨겨도 서버 권한 검사는 생략하지 않는다.

### Realtime
- 채널 이름에 `orgId`와 대상 id를 넣고, cleanup에서 `removeChannel`을 호출한다.
- 관련 없는 org나 대상의 이벤트는 무시한다.
- effect 의존성에 렌더마다 새로 만들어지는 배열/객체를 넣지 않는다. 배열은 `useMemo`로 고정해서 넘긴다.

### 페이지
동기 page → `Suspense`(skeleton) → params와 사용자 확인 → 데이터 조회 → `HydrationBoundary` 순서로 구성한다.

### 문구
사용자에게 보이는 문구는 한국어로 쓰고 `Org`는 "밴드"로 표기한다. 개발자용 내부 오류는 영어를 쓸 수 있다.

## 5. 공통

- import 별칭은 `@features/…`, `@libs/…`, `@/components/…`를 쓴다. 같은 feature 안에서는 상대 경로를 쓴다.
- 컴포넌트 파일은 `PascalCase.tsx`, 훅은 `useCamelCase.ts`, `components/ui`는 shadcn 기본값인 `kebab-case.tsx`다.
- 포맷은 Prettier를 따른다. 생성 코드(`src/generated`)는 수정하지 않는다.
- 브랜치는 `feature/<이슈번호>-<짧은-설명>`이다. 봇이 만드는 브랜치도 같다.
- DB 변경은 `assassin-migration` 스킬을 따른다.

## 6. ymm

- ESM이므로 상대 import에 `.js` 확장자를 붙인다. 기존 스타일(작은따옴표, 세미콜론 없음)을 유지한다.
- 환경변수는 `config.ts`에서만 읽는다. 추가하거나 바꾸면 `.env.example`과 README도 갱신한다.
- 채널별 런타임 상태는 `*Store.ts`에 두고, 종료·실패·`!stop` 경로에서 모두 정리한다.
- 외부 값이 들어가는 명령은 문자열 `execSync` 대신 인자 배열을 받는 `execFileSync`나 `spawn`으로 실행한다.
- store와 순수 함수를 바꾸면 `tests/`에 테스트를 추가한다.

## 7. 완료 전 확인

```bash
# assassin
pnpm assassin exec tsc --noEmit
pnpm assassin exec eslint <변경한 파일>

# ymm
pnpm ymm exec tsc --noEmit
pnpm ymm test
```

- [ ] 계층을 건너뛴 import가 없다
- [ ] 권한 검사와 `orgId` 조건이 둘 다 있다
- [ ] 생성/수정 입력을 저장 전에 검증한다
- [ ] 서버 캐시와 클라이언트 캐시를 모두 갱신한다
