#!/bin/sh
# Linux-x64 Vercel build launcher. Fetch the already-reviewed Bun binary,
# not an installer script; keep local/global runtimes and dependency trust intact.
set -eu
[ "$(uname -s)" = Linux ] && [ "$(uname -m)" = x86_64 ] || {
  echo 'Pinned Bun build launcher supports Linux x64 only' >&2; exit 1;
}
root=$(pwd -P)
[ ! -L "$root/.vercel" ] || { echo 'Refusing linked .vercel cache' >&2; exit 1; }
mkdir -p "$root/.vercel"
caller_umask=$(umask)
umask 077
cache="$root/.vercel/loom-bun-1.5.0"
[ ! -L "$cache" ] || { echo 'Refusing linked Bun cache' >&2; exit 1; }
mkdir -p "$cache"
[ "$(realpath "$cache")" = "$cache" ] || { echo 'Unexpected Bun cache path' >&2; exit 1; }
binary="$cache/bun"
[ ! -L "$binary" ] || { echo 'Refusing linked Bun binary' >&2; exit 1; }
if [ -e "$binary" ] && [ ! -f "$binary" ]; then
  echo 'Refusing non-regular Bun binary' >&2; exit 1
fi
archive_sha=ad27ca7de655a39872dbc6827bb41cd1bdc321eeeacb6d84861d28908784f7b6
binary_sha=323303f7f3d43ff465f76d452a6a3a4a95c1493f76a4441b3f819f9a4e197f63
verification_failed() {
  printf 'Pinned Bun 1.5.0: %s verification failed. Check the download or remove .vercel/loom-bun-1.5.0 and retry.\n' "$1" >&2
  exit 1
}
if [ ! -e "$binary" ]; then
  printf '%s\n' 'Pinned Bun 1.5.0: fetching verified binary' >&2
  temporary=$(mktemp -d "$cache/fetch.XXXXXXXX")
  trap 'rm -rf -- "$temporary"' EXIT
  trap 'exit 129' HUP
  trap 'exit 130' INT
  trap 'exit 143' TERM
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' \
    --connect-timeout 15 --max-time 90 --max-filesize 85000000 \
    'https://registry.npmjs.org/@oven/bun-linux-x64/-/bun-linux-x64-1.5.0.tgz' \
    --output "$temporary/package.tgz"
  printf '%s  %s\n' "$archive_sha" "$temporary/package.tgz" | sha256sum --check --status || verification_failed archive
  # Extract one named member to stdout; never unpack archive paths into the app.
  tar -xOzf "$temporary/package.tgz" package/bin/bun > "$temporary/bun"
  printf '%s  %s\n' "$binary_sha" "$temporary/bun" | sha256sum --check --status || verification_failed binary
  chmod 755 "$temporary/bun"
  [ "$("$temporary/bun" --no-env-file --version)" = 1.5.0 ] || verification_failed version
  [ ! -L "$root/.vercel" ] && [ ! -L "$cache" ] && [ "$(realpath "$cache")" = "$cache" ] || {
    echo 'Bun cache path changed during download' >&2; exit 1;
  }
  [ ! -e "$binary" ] && [ ! -L "$binary" ] || {
    echo 'Bun cache entry changed during download' >&2; exit 1;
  }
  # Linux -T prevents a destination symlink/directory from redirecting publication.
  mv -T -- "$temporary/bun" "$binary"
  rm -rf -- "$temporary"
  trap - EXIT HUP INT TERM
fi
printf '%s  %s\n' "$binary_sha" "$binary" | sha256sum --check --status || verification_failed cache
[ "$("$binary" --no-env-file --version)" = 1.5.0 ] || verification_failed version
PATH="$cache:$PATH"
export PATH
printf '%s\n' 'Pinned Bun 1.5.0: verified binary ready' >&2
# Keep the cache private without changing permissions on build artifacts.
umask "$caller_umask"
exec "$binary" --no-env-file "$@"
