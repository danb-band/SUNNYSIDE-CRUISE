#!/usr/bin/env bash
# 서버에서 실행: deploy.sh <이미지>
# 새 이미지가 정상 응답하지 않으면 직전 이미지와 .env로 되돌리고 실패로 종료한다.
set -euo pipefail
cd "$(dirname "$0")"

new_image=$1
prev_image=$(cat .current-image 2>/dev/null || true)

# .env는 컨테이너에만 전달하고, compose 파일의 변수 치환에는 쓰지 않는다
compose() { docker compose --env-file /dev/null "$@"; }

start() {
  IMAGE=$1 compose up -d --wait --wait-timeout 120
}

# 이미지를 먼저 받는다. 여기서 실패하면 실행 중인 앱은 그대로 유지된다
docker pull -q "$new_image"

if [ -f .env ]; then cp -p .env .env.prev; fi
mv .env.new .env

if start "$new_image"; then
  echo "$new_image" > .current-image
  # 일주일이 지난, 사용하지 않는 이미지를 지워 디스크가 차지 않게 한다
  docker image prune -af --filter "until=168h"
  echo "배포 완료: $new_image"
  exit 0
fi

echo "새 버전이 응답하지 않습니다. 최근 로그:" >&2
IMAGE=$new_image compose logs --tail 50 >&2 || true

if [ -n "$prev_image" ] && [ -f .env.prev ]; then
  cp -p .env.prev .env
  start "$prev_image"
  echo "이전 버전으로 복구했습니다: $prev_image" >&2
fi
exit 1
