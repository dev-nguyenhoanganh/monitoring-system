#!/usr/bin/env bash
# Quyết định job nào trong code-quality.yml cần chạy.
#
# Quy tắc cho từng job (CHECK_NAME + regex file liên quan):
#   - push lên main, hoặc không xác định được diff  -> chạy
#   - PR opened/reopened/ready_for_review            -> chạy nếu PR có file liên quan
#   - PR synchronize nhưng không dùng được commit trước (force-push, BEFORE_SHA rỗng/000…)
#                                                    -> xử lý như PR mới mở (diff với base)
#   - PR synchronize (push thêm commit):
#       lần push này đụng file liên quan               -> chạy
#       không đụng, và check cùng tên trên commit trước
#       đã success/skipped                            -> bỏ qua (đã pass, không chạy lại)
#       không đụng, nhưng commit trước fail/cancel/chưa có -> chạy
#
# Chỉ `success` và `skipped` được coi là đã pass. `skipped` an toàn vì job chỉ bị skip
# khi commit trước đã pass, hoặc PR chưa từng có file liên quan. Mọi kết luận khác
# (failure, cancelled, timed_out, action_required, chưa có check) -> chạy lại.
#
# Env vào: EVENT_NAME, ACTION, BASE_SHA, HEAD_SHA, BEFORE_SHA, REPO, GH_TOKEN,
#          ESLINT_CHECK, SPELL_CHECK: phải trùng `name:` của job trong code-quality.yml.
#          Sai tên -> không tìm thấy check -> luôn chạy lại (tốn thời gian, không sai kết quả).
# Ghi ra $GITHUB_OUTPUT: eslint=true|false, spell=true|false
set -euo pipefail

# File làm thay đổi kết quả job: code, config của tool, dependency, và chính workflow/script này
SELF_RE='^\.github/workflows/code-quality\.yml$|^\.github/scripts/detect-changes\.sh$'
DEPS_RE='(^|/)package\.json$|(^|/)pnpm-(lock|workspace)\.yaml$|^\.nvmrc$'
ESLINT_RE='\.(js|mjs|cjs|ts|tsx|mts|cts|vue)$|(^|/)eslint\.config\.[cm]?[jt]s$|(^|/)tsconfig[^/]*\.json$'"|$DEPS_RE|$SELF_RE"
SPELL_RE='\.(js|mjs|cjs|ts|tsx|mts|cts|vue|ya?ml)$|(^|/)\.?c?spell(\.config)?\.(json|ya?ml|[cm]?js)$'"|$DEPS_RE|$SELF_RE"

out="${GITHUB_OUTPUT:-/dev/stdout}"

emit() { echo "$1=$2" >> "$out"; echo "→ $1: $2 ($3)"; }

if [ "$EVENT_NAME" != "pull_request" ]; then
  emit eslint true "event $EVENT_NAME"; emit spell true "event $EVENT_NAME"; exit 0
fi

# File thay đổi: synchronize -> chỉ lần push này; còn lại -> toàn PR
mode=pr
if [ "$ACTION" = "synchronize" ] && [ -n "${BEFORE_SHA:-}" ] \
   && [ -n "${BEFORE_SHA//0/}" ] \
   && git cat-file -e "${BEFORE_SHA}^{commit}" 2>/dev/null; then
  mode=push
  files=$(git diff --name-only "$BEFORE_SHA" "$HEAD_SHA")
elif files=$(git diff --name-only "$BASE_SHA...$HEAD_SHA" 2>/dev/null); then
  :
else
  emit eslint true "không lấy được diff"; emit spell true "không lấy được diff"; exit 0
fi

echo "Mode: $mode"; echo "Files:"; printf '%s\n' "$files" | sed 's/^/  /'

previous_passed() {
  # Kết luận gần nhất của check tên $1 trên commit BEFORE_SHA
  local c
  c=$(gh api "repos/$REPO/commits/$BEFORE_SHA/check-runs" -f check_name="$1" -X GET \
        --jq '.check_runs[0].conclusion // ""' 2>/dev/null || echo "")
  echo "  check '$1' trên ${BEFORE_SHA:0:7}: ${c:-none}" >&2
  [ "$c" = success ] || [ "$c" = skipped ]
}

decide() { # $1 = output key, $2 = regex, $3 = tên check
  if printf '%s\n' "$files" | grep -Eq "$2"; then
    emit "$1" true "có file liên quan"
  elif [ "$mode" = pr ]; then
    emit "$1" false "PR không có file liên quan"
  elif previous_passed "$3"; then
    emit "$1" false "không đổi file liên quan và commit trước đã pass"
  else
    emit "$1" true "commit trước chưa pass"
  fi
}

decide eslint "$ESLINT_RE" "${ESLINT_CHECK:?}"
decide spell "$SPELL_RE" "${SPELL_CHECK:?}"
