#!/usr/bin/env bash
# Terraform 워크플로(.github/workflows/terraform.yml)의 단계들(#300).
# 설계: docs/superpowers/specs/2026-12-22-terraform-actions-design.md §5.1
#
# 실행 기록은 공개된다. Terraform 원문은 파일로만 보내고, 요약과 가린 오류만 찍는다.
# 쓰는 법: terraform-run.sh prepare|fresh|init|plan|apply
set -euo pipefail

SCRIPTS=.github/scripts
WORK="${RUNNER_TEMP:?}/terraform"
VARS="$WORK/terraform.tfvars"
export TF_IN_AUTOMATION=1 CHECKPOINT_DISABLE=1

say() { printf '%s\n' "$1" | tee -a "$GITHUB_STEP_SUMMARY"; }

stop() {
  say "$1"
  exit 1
}

# 상태 버킷의 객체 하나. 이름의 / 는 %2F 로 적는다.
bucket_get() {
  curl -fsS -H "Authorization: Bearer $GCS_TOKEN" -o "$2" \
    "https://storage.googleapis.com/storage/v1/b/$BUCKET/o/${1//\//%2F}?alt=media"
}

# ifGenerationMatch=0: 이미 있으면 덮어쓰지 않고 실패한다.
bucket_put() {
  curl -fsS -H "Authorization: Bearer $GCS_TOKEN" \
    -H "Content-Type: application/octet-stream" --data-binary "@$2" -o "$WORK/upload.json" \
    "https://storage.googleapis.com/upload/storage/v1/b/$BUCKET/o?uploadType=media&ifGenerationMatch=0&name=${1//\//%2F}"
}

# terraform 을 부르고 원문은 파일로 보낸다. 0 과 2(-detailed-exitcode 의 '바뀜 있음')만 돌려주고, 나머지는 가린 오류를 찍고 끝낸다.
tf() {
  local log="$WORK/$1.log" code=0
  terraform "-chdir=infra/$ROOT" "$@" >"$log" 2>&1 || code=$?
  if [ "$code" -ne 0 ] && [ "$code" -ne 2 ]; then
    node "$SCRIPTS/terraform-plan.mjs" error "$log" "$VARS" >"$WORK/error.txt"
    cat "$WORK/error.txt"
    {
      printf 'Terraform %s 이 실패했습니다.\n\n' "$1"
      sed 's/^/    /' "$WORK/error.txt"
      if [ "$1" = apply ]; then
        printf '\n일부만 적용됐을 수 있습니다. 이 워크플로를 다시 시작해 남은 차이를 봅니다.\n'
      fi
    } >>"$GITHUB_STEP_SUMMARY"
    exit 1
  fi
  return "$code"
}

# Vercel 에 낼 증명서. 부를 때마다 새로 받아(몇 분이면 끝난다) 그 명령에만 준다.
vercel_tf() {
  local token
  token="$(curl -fsS -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" "$ACTIONS_ID_TOKEN_REQUEST_URL" | jq -er .value)" ||
    stop "GitHub 증명서를 받지 못했습니다."
  echo "::add-mask::$token"
  VERCEL_TERRAFORM_OIDC_TOKEN="$token" tf "$@"
}

# 브랜치가 루트를 정한다. 열쇠가 없는 작업에서 돈다.
prepare() {
  local root needed=true files
  case "$GITHUB_REF" in
    refs/heads/main) root=vercel ;;
    refs/heads/dev) root=staging ;;
    *) stop "main(프로덕션)이나 dev(시험 서버)에서만 돌립니다." ;;
  esac
  if [ "$GITHUB_EVENT_NAME" = push ] && git cat-file -e "$BEFORE^{commit}" 2>/dev/null; then
    files="$(git diff --name-only "$BEFORE" "$GITHUB_SHA" -- "infra/$root/*.tf" "infra/$root/.terraform.lock.hcl")"
    if [ -z "$files" ]; then
      needed=false
      say "infra/$root 의 설정이 바뀌지 않아 돌리지 않습니다."
    else
      # 커밋 제목은 남이 쓴 글일 수 있다. 들여 쓴 코드 칸에만 넣고 기록에는 찍지 않는다.
      {
        printf 'infra/%s 를 고친 머지입니다. 승인하면 plan 을 돌립니다.\n\n' "$root"
        git log --max-count=20 --format='    %h %s' "$BEFORE..$GITHUB_SHA" -- "infra/$root"
        printf '\n바뀐 파일\n\n'
        printf '%s\n' "$files" | sed 's/^/    /'
      } >>"$GITHUB_STEP_SUMMARY"
    fi
  else
    if [ "$GITHUB_EVENT_NAME" = push ]; then
      say "infra/$root: 무엇이 바뀌었는지 모르는 push 입니다(앞 커밋이 없음). 승인하면 plan 을 돌립니다."
    else
      say "infra/$root 를 손으로 시작했습니다. 승인하면 plan 을 돌립니다."
    fi
  fi
  printf 'root=%s\nneeded=%s\n' "$root" "$needed" >>"$GITHUB_OUTPUT"
}

# 승인을 기다리는 사이 새 머지가 들어왔으면 멈춘다(옛 설정으로 되돌리지 않게).
fresh() {
  git fetch --quiet --no-tags --depth=1 origin "$GITHUB_REF"
  if ! git diff --quiet HEAD FETCH_HEAD -- "infra/$ROOT" .github; then
    stop "이 실행을 시작한 뒤 설정이 또 바뀌었습니다. 더 새 실행을 쓰세요. 없으면 워크플로를 손으로 시작합니다."
  fi
}

init() {
  mkdir -p "$WORK"
  bucket_get "vars/$ROOT.tfvars" "$VARS" ||
    stop "값 파일을 받지 못했습니다(infra/README.md '처음 설정' 3)."
  node "$SCRIPTS/terraform-plan.mjs" mask "$VARS"
  tf init -input=false -no-color -lockfile=readonly \
    "-backend-config=bucket=$BUCKET" "-backend-config=prefix=$ROOT"
}

plan() {
  local file="$WORK/plan.bin" object="plans/$ROOT/$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
  # plan 신원은 상태에 쓰지 못해 잠그지 않는다. 그사이 상태가 바뀌면 apply 때 Terraform 이 거절한다.
  vercel_tf plan -input=false -no-color -lock=false "-var-file=$VARS" "-out=$file"
  terraform "-chdir=infra/$ROOT" show -json "$file" >"$WORK/plan.json" 2>"$WORK/show.log" ||
    stop "plan 을 읽지 못했습니다."
  node "$SCRIPTS/terraform-plan.mjs" judge "$ROOT" "$WORK/plan.json"
  if grep -qx status=apply "$GITHUB_OUTPUT"; then
    bucket_put "$object" "$file"
    printf 'plan_object=%s\nplan_sha=%s\n' "$object" "$(sha256sum "$file" | cut -d' ' -f1)" >>"$GITHUB_OUTPUT"
  fi
}

apply() {
  local file="$WORK/plan.bin" left=0
  bucket_get "${PLAN_OBJECT:?}" "$file" ||
    stop "승인한 plan 파일을 받지 못했습니다. 하루가 지나면 지워집니다. 워크플로를 손으로 다시 시작합니다."
  if [ "$(sha256sum "$file" | cut -d' ' -f1)" != "${PLAN_SHA:?}" ]; then
    stop "승인한 plan 과 다른 파일입니다. 적용하지 않습니다."
  fi
  vercel_tf apply -input=false -no-color "$file"
  say "적용됨. 환경 변수는 Vercel 에서 Redeploy 해야 들어갑니다."
  vercel_tf plan -input=false -no-color -lock=false "-var-file=$VARS" -detailed-exitcode || left=$?
  if [ "$left" -ne 0 ]; then
    stop "적용했는데 남은 차이가 있습니다. 워크플로를 다시 시작해 무엇인지 봅니다."
  fi
  say "다시 확인: 남은 차이 없음."
}

case "${1:-}" in
  prepare | fresh | init | plan | apply) "$1" ;;
  *)
    echo "쓰는 법: terraform-run.sh prepare|fresh|init|plan|apply" >&2
    exit 1
    ;;
esac
