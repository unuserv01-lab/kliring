#!/usr/bin/env bash
# Linux x86_64. One ephemeral or user-owned runner. No sudo.
set -euo pipefail
test "$(uname -sm)" = "Linux x86_64" || { echo "Use a Linux x86_64 runner for this installer" >&2; exit 1; }
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
export PATH="$HOME/.cargo/bin:$PATH"
if ! command -v rustup >/dev/null; then
  curl -fsSL --retry 3 https://sh.rustup.rs -o "$tmp/rustup.sh"
  sh "$tmp/rustup.sh" -y --profile minimal --default-toolchain none --no-modify-path
fi
rustup toolchain install 1.95.0 --profile minimal --target wasm32v1-none --component rustfmt
url=https://github.com/stellar/stellar-cli/releases/download/v30.1.0/stellar-cli-30.1.0-x86_64-unknown-linux-gnu.tar.gz
curl -fsSL --retry 3 "$url" -o "$tmp/cli.tgz"
echo "3b63e324c205273d06bced9a629b8b797b39bd160c75badfc261cebf0fcba67b  $tmp/cli.tgz" | sha256sum -c -
tar -xzf "$tmp/cli.tgz" -C "$tmp" stellar
mkdir -p "$HOME/.local/kliring/bin"
install -m 755 "$tmp/stellar" "$HOME/.local/kliring/bin/stellar"
export PATH="$HOME/.local/kliring/bin:$PATH"
if [[ -n "${GITHUB_PATH:-}" ]];then
  printf '%s\n' "$HOME/.cargo/bin" "$HOME/.local/kliring/bin" >> "$GITHUB_PATH"
fi
rustc -V
stellar --version
echo 'Run: export PATH="$HOME/.local/kliring/bin:$HOME/.cargo/bin:$PATH"'
