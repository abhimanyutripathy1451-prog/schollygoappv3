#!/usr/bin/env bash
# Read-only production checks. No login, cookies, response bodies or student data.
set -euo pipefail
origin=https://app.schollygo.com
check() {
    local path=$1 expected=$2 type=$3 result
    result=$(curl -q -sS --connect-timeout 5 --max-time 15 -o /dev/null \
        -w '%{http_code} %{content_type}' "$origin$path") || return 1
    printf '%s  %s\n' "$path" "$result"
    [[ ${result%%;*} == "$expected $type" ]] || {
        echo "Expected $expected $type" >&2
        return 1
    }
}
check / 200 text/html
check /api/v2/curriculums 200 application/json
check /api/v2/auth/me 401 application/json
check /sw.js 200 application/javascript
check /registerSW.js 200 application/javascript
echo 'Public production checks passed.'
