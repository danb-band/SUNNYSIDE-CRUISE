#!/usr/bin/env bash
# CI에서 실제 deploy.sh로 정상 배포와 실패 시 복구를 확인한다: test-deploy.sh <이미지>
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
dir=$(mktemp -d)
cp "$here/compose.yaml" "$here/deploy.sh" "$dir"

# 레지스트리에서 받는 과정까지 같게 하려고 로컬 레지스트리를 쓴다
docker run -d --name test-registry -p 127.0.0.1:5000:5000 registry:3 > /dev/null
good=localhost:5000/assassin:good
broken=localhost:5000/assassin:broken
docker tag "$1" "$good"
printf 'FROM %s\nCMD ["node", "-e", "process.exit(1)"]\n' "$good" | docker build -t "$broken" -
for i in $(seq 20); do curl -fs http://localhost:5000/v2/ > /dev/null && break; sleep 1; done
docker push -q "$good"
docker push -q "$broken"

write_env() {
  printf 'DIRECT_URL=postgresql://ci:p$a#ss@127.0.0.1:5432/ci\nRESEND_API_KEY=re_ci\nMARK=%s\n' "$1" > "$dir/.env.new"
}
running() { docker inspect assassin-app-1 --format '{{.Config.Image}}'; }

write_env good
"$dir/deploy.sh" "$good"
curl -fsS -o /dev/null http://127.0.0.1:3000/login
[ "$(docker exec assassin-app-1 printenv DIRECT_URL)" = 'postgresql://ci:p$a#ss@127.0.0.1:5432/ci' ]
docker exec assassin-app-1 node -v

write_env broken
if "$dir/deploy.sh" "$broken"; then echo "깨진 이미지가 성공으로 처리됐습니다" >&2; exit 1; fi
[ "$(running)" = "$good" ]
[ "$(docker exec assassin-app-1 printenv MARK)" = good ]
curl -fsS -o /dev/null http://127.0.0.1:3000/login

echo "이미지 크기: $(docker image inspect "$good" --format '{{.Size}}' | numfmt --to=iec)"
docker stats --no-stream --format '메모리: {{.MemUsage}}' assassin-app-1
if docker run --rm "$good" sh -c 'find /app -name ".env*" -not -path "*/node_modules/*" | grep .'; then
  echo "이미지에 .env 파일이 있습니다" >&2; exit 1
fi
echo "배포와 복구 테스트 통과"
