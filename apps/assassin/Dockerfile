# 레포 루트에서 빌드한다:
#   docker build -f apps/assassin/Dockerfile --build-arg NODE_VERSION="$(cat .nvmrc)" .
ARG NODE_VERSION

FROM node:${NODE_VERSION}-slim AS builder
WORKDIR /app

# pnpm 버전은 package.json의 packageManager를 따른다
COPY package.json ./
RUN npm install -g "$(node -p "require('./package.json').packageManager")"

COPY pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/assassin/package.json apps/assassin/
COPY apps/ymm/package.json apps/ymm/
COPY packages/global-eslint/package.json packages/global-eslint/
RUN pnpm install --frozen-lockfile

COPY . .

# NEXT_PUBLIC_* 값은 브라우저 코드에 포함되는 공개 값이라 빌드할 때 필요하다
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_APP_URL
ARG DEPLOYMENT_ID
ENV NEXT_TELEMETRY_DISABLED=1

# 서버 비밀값은 실행할 때 전달한다. 아래는 모듈 로딩 검사만 통과시키는 가짜 값이다
RUN export DIRECT_URL=postgresql://build:build@127.0.0.1:5432/build RESEND_API_KEY=re_build \
  && pnpm assassin db:generate \
  && pnpm assassin build

FROM node:${NODE_VERSION}-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
# 서버가 그린 날짜와 시각이 한국 사용자의 브라우저와 같아야 한다
ENV TZ=Asia/Seoul

COPY --from=builder --chown=node:node /app/apps/assassin/.next/standalone ./
COPY --from=builder --chown=node:node /app/apps/assassin/.next/static ./apps/assassin/.next/static
COPY --from=builder --chown=node:node /app/apps/assassin/public ./apps/assassin/public

USER node
EXPOSE 3000
CMD ["node", "apps/assassin/server.js"]
