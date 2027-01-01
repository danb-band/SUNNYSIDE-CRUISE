This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

```bash
pnpm install

pnpm assassin dev # at root
pnpm dev # at assassin directory
```

### Prisma init

```bash
pnpm install # (새로운 환경변수 추가)
pnpm assassin exec prisma init # (prisma init)
pnpm assassin db:pull # (supabase database를 읽어서 prisma/schema.prisma 파일을 자동 생성)
pnpm assassin db:generate # (prisma/schema.prisma를 읽어서 타입과 클라이언트 코드 생성)
```

### 디렉토리 구조

```
assassin/
├── src/
│   ├── app/ (App Router 구조)
│   │   └── song/[songId]
│   ├── components/
│   │   ├── common/
│   │   ├── season/
│   │   └── song/
│   ├── features/ (도메인, 비즈니스 로직. UI로직 XXXXX)
│   │   ├── comment/
│   │   ├── player/
│   │   ├── season/
│   │   └── song/
│   ├── libs/
│   │   └── supabase/ (DB 클라이언트)
│   │   └── utils/
│   └── stores/ (상태 관리)

```

## 배포

`main`에 머지하면 `.github/workflows/deploy.yml`이 이미지를 빌드해 GHCR에 올리고, DB 마이그레이션을 적용한 뒤 서버의 컨테이너를 교체한다. 새 버전이 응답하지 않으면 이전 이미지로 되돌리고 워크플로를 실패로 표시한다.

### 버전 관리

| 대상 | 기준 파일 |
| --- | --- |
| Node | `.nvmrc` (로컬 `nvm use`, CI, Docker 이미지가 모두 읽음) |
| pnpm | `package.json`의 `packageManager` |

둘 다 정확한 버전을 적는다. 자동으로 올라가지 않으므로 패키지를 업데이트할 때 함께 올린다.

### 서버 준비

- Docker와 Compose 2.30 이상, `127.0.0.1:3000`으로 전달하는 nginx
- Secrets: `EC2_HOST`, `EC2_USER`, `EC2_SSH_KEY`
- Variables: `SSH_KNOWN_HOSTS` (`ssh-keyscan <서버>` 결과. 서버의 실제 호스트 키와 같은지 확인한 값)

### DB 마이그레이션

- 파일 이름의 버전 번호(앞 14자리)는 겹치면 안 된다. CI가 검사한다.
- 앱이 이전 버전으로 복구돼도 DB는 되돌아가지 않는다. 이전 버전의 앱도 동작하는 변경만 배포한다. 컬럼 삭제는 그 컬럼을 쓰지 않는 버전을 먼저 배포한 다음에 한다.
- 처음 켜기 전에 운영 DB의 적용 이력을 맞춰야 한다. 이력이 비어 있으면 과거 마이그레이션이 다시 실행된다.
  1. 운영 DB를 백업한다.
  2. `supabase migration list --db-url <DIRECT_URL>`로 이력을 확인한다.
  3. 실제로 적용된 버전만 `supabase migration repair --status applied <버전> --db-url <DIRECT_URL>`로 기록한다.
  4. `supabase db push --dry-run --db-url <DIRECT_URL>`에 적용할 항목이 없는지 확인한다.
  5. 레포 변수 `DB_MIGRATIONS_ENABLED`를 `true`로 설정한다.
