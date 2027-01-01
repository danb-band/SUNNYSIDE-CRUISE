# 아키텍처 의도

왜 이 구조인지 설명한다. 구체적인 작성 규칙은 [conventions.md](./conventions.md)에 있다.
규칙에 없는 상황에서는 이 문서의 의도에 맞는 쪽을 고른다.

## 프로젝트

| 경로 | 역할 |
|---|---|
| `apps/assassin` | 밴드 합주 관리 웹앱 (Next.js, Prisma, Supabase, TanStack Query, Zod) |
| `apps/ymm` | Discord에서 Claude/Codex를 실행하는 봇 |
| `packages/global-eslint` | 공용 ESLint 설정 |

소규모로 쓰는 비상업 앱이다. 미래를 대비한 추상화보다 단순하고 일관된 코드를 우선한다.

## 도메인

```
Org ─ Season ─ Song ─ Player / Comment / SongLike
    └ CalendarEvent ─ CalendarEventRsvp / CalendarEventSong
```

- `Org`(화면 표기: 밴드)가 데이터 격리 경계다. 한 밴드의 데이터가 다른 밴드에 보이거나 수정되면 안 된다.
- `Season`과 `CalendarEvent`만 `orgId`를 직접 가진다. 나머지는 부모 관계를 따라 org를 확인한다.

## 계층

```
서버 렌더링:  page ───────────────────────────────┐
클라이언트:   component → hooks → queries/mutations → actions → service → repository → DB
```

page도 service를 통해 DB에 접근한다. 의존은 오른쪽으로만 흐른다.

| 계층 | 책임 | 분리한 이유 |
|---|---|---|
| component | 화면과 UI 상태 | 데이터 흐름이 바뀌어도 화면은 그대로 둔다 |
| hooks | query/mutation 조합, 폼, 파생 상태 | 컴포넌트가 데이터 출처를 모르게 한다 |
| queries/mutations | 서버 상태와 클라이언트 캐시 | 캐시 갱신 규칙을 한곳에 둔다 |
| actions | 인증, service 호출, 서버 캐시 무효화 | 브라우저가 호출할 수 있는 공개 진입점이다 |
| service | 권한, 입력/출력 검증, 도메인 규칙, 트랜잭션 | 어디서 호출하든 같은 규칙을 적용한다 |
| repository | org 범위가 걸린 Prisma 쿼리 | 쿼리를 모아 범위 누락을 막는다 |

## 핵심 결정

### 권한은 애플리케이션 계층에서 보장한다
- Server Action은 화면 없이도 호출할 수 있다. 클라이언트 검증은 UX용이고, 보장은 서버가 한다.
- service의 멤버십 검사와 repository의 `orgId` 조건을 **둘 다** 둔다. 하나가 빠져도 다른 하나가 막는다.
- 데이터는 Server Action이나 서버 페이지로만 읽고 쓴다. 브라우저 Supabase 클라이언트는 인증과 Realtime 전용이다.

**알고 수용한 한계:** 일부 테이블의 RLS는 org를 구분하지 않는다. 공개 키로 Supabase API를 직접 호출하는 경로는 앱 코드로 막을 수 없다. 현재는 앱 계층 정리를 우선하고 RLS 강화는 보류한다. RLS가 막아 줄 것이라고 가정하고 앱 계층의 검사를 생략하지 않는다.

### 검증은 DB의 양쪽에서 한다
- 저장 전 입력 검증: 잘못된 행이 남지 않게 한다. 목록은 배열 전체를 검증하므로 잘못된 행 하나가 목록 전체를 실패시킬 수 있다.
- 조회 후 출력 검증: DB와 Zod 스키마가 어긋나면 바로 드러나게 한다.

### 캐시는 두 층이다
- 서버: `"use cache"`와 태그로 첫 화면을 빠르게 만든다.
- 클라이언트: TanStack Query가 이후의 상태를 관리한다.
- 데이터를 바꾸면 **두 층을 모두** 갱신한다. Realtime은 다른 사용자의 변경을 반영하는 수단이며, 내 mutation의 캐시 갱신을 대신하지 않는다.

### 의도적으로 허용하는 데이터
아래는 버그가 아니다. 정리 로직이나 제약을 추가하지 않는다.

- 멤버가 탈퇴하거나 제거되어도 그 사람의 파트와 참석 기록은 **그대로 남긴다.** 앞으로의 일정도 마찬가지다.
- 같은 곡에 같은 사람을 같은 악기로 여러 번 등록할 수 있다.

### ymm은 신뢰된 사용자를 위한 도구다
메시지가 곧 로컬 명령 실행으로 이어진다. 명령 채널에 쓸 수 있는 사람은 실행 권한을 가진 것과 같으므로, 수신 범위를 넓히는 변경은 보안 변경으로 다룬다.
