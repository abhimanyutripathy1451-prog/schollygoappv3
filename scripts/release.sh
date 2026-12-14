#!/usr/bin/env bash
# Ubuntu VPS, existing schollygoappv3 project. Entrypoints start in the repo root.
set -euo pipefail
umask 077
fail() { echo "$*" >&2; exit 1; }
[[ $(git branch --show-current) == master ]] || fail 'Run this on the production master checkout.'
[[ -f .env ]] || fail 'Missing production .env.'
state=$(git rev-parse --absolute-git-dir)/schollygo-releases
mkdir -p "$state"
exec 9>"$state/lock"
flock -n 9 || fail 'Another release is in progress.'

compose() {
    docker compose -p schollygoappv3 --project-directory "$PWD" --env-file "$PWD/.env" "$@"
}

# Store the Compose definition alongside the exact images used by the running containers.
# No secrets from .env or container inspection go into the snapshot.
snapshot() {
    local dir=$1 service id image tag
    printf 'services:\n' > "$dir/images.yml"
    for service in frontend session; do
        id=$(compose -f "$state/current.yml" ps --status running -q "$service")
        [[ -n $id && $id != *$'\n'* ]] || fail "Expected one running $service container."
        image=$(docker inspect --format '{{.Image}}' "$id")
        [[ $image =~ ^sha256:[a-f0-9]{64}$ ]] || fail "Invalid $service image ID."
        tag="schollygoappv3-$service:backup-${image:7:16}"
        docker image tag "$image" "$tag"
        printf '  %s:\n    image: %s\n' "$service" "$tag" >> "$dir/images.yml"
    done
    cp "$state/current.yml" "$dir/compose.yml"
}

verify() {
    for delay in 2 5 10; do
        sleep "$delay"
        if bash verify.sh; then return 0; fi
    done
    echo 'Checks failed. Inspect docker compose ps and logs before retrying.' >&2
    return 1
}

rollback() {
    [[ -s $state/previous ]] || fail 'No saved release available.'
    local dir
    dir=$(cat "$state/previous")
    [[ $dir == "$state"/snapshot.* && -s $dir/images.yml && -s $dir/compose.yml ]] ||
        fail 'Missing rollback files.'
    compose -f "$dir/compose.yml" -f "$dir/images.yml" up -d --no-build --pull never \
        --force-recreate session frontend
    cp "$dir/compose.yml" "$state/current.yml"
    verify
    echo 'Previous images restored. Git and persistent data were left in place.'
}

case ${1:-} in
    rollback) rollback; exit 0 ;;
    deploy) ;;
    *) fail 'Use ./deploy.sh or ./rollback.sh.' ;;
esac

changes=$(git status --porcelain --untracked-files=normal)
[[ -z $changes ]] ||
    fail 'Production checkout has local changes. Review git status before deploying.'
if [[ ! -s $state/current.yml ]]; then cp docker-compose.yml "$state/current.yml"; fi
git fetch origin master
# Refuse unpublished local commits, diverged history and force-pushed releases.
git merge-base --is-ancestor HEAD FETCH_HEAD || fail 'master cannot fast-forward to the remote.'
git merge --ff-only FETCH_HEAD
git log -1 --oneline
compose -f docker-compose.yml config --quiet
dir=$(mktemp -d "$state/snapshot.XXXXXXXX")
snapshot "$dir"
compose -f docker-compose.yml build session frontend
compose -f docker-compose.yml run --rm --no-deps frontend nginx -t

# Publish the rollback target only after the build and configuration checks succeed.
printf '%s\n' "$dir" > "$state/previous.new"
mv "$state/previous.new" "$state/previous"
if ! compose -f docker-compose.yml up -d --no-build --pull never --force-recreate session frontend; then
    fail 'Startup failed. Run ./rollback.sh to restore the saved images.'
fi
cp docker-compose.yml "$state/current.yml"
verify || fail 'Production checks failed. Run ./rollback.sh if the new release is at fault.'
echo 'Release complete. Confirm a signed-in student journey before closing the release.'
