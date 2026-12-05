#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

TERMS_FILE="${SANITIZE_TERMS_FILE:-$ROOT/.sanitize-terms.local.txt}"
TERMS_BASENAME="$(basename "$TERMS_FILE")"

echo "=== 1. Scanning for credentials, tokens, and private keys ==="
CRED_PATTERN='(sk-[A-Za-z0-9]{16,}|tk_[A-Za-z0-9]{10,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[bp]-[A-Za-z0-9-]+|AIza[0-9A-Za-z_-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|Authorization:[[:space:]]*Bearer[[:space:]]+[^[:space:]<]+)'
CRED_HITS="$(grep -rlE --exclude-dir=.git --exclude-dir=__pycache__ --exclude=check_sanitization.sh --exclude="$TERMS_BASENAME" "$CRED_PATTERN" . || true)"
if [[ -n "$CRED_HITS" ]]; then
  echo "[FAIL] Possible credential or private key found in:"
  echo "$CRED_HITS"
  exit 1
fi

echo "=== 2. Scanning for local absolute paths and private LAN IPs ==="
PATH_PATTERN='(/Users/[A-Za-z0-9._-]+|C:\\Users\\[A-Za-z0-9._-]+|10\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}|192\.168\.[0-9]{1,3}\.[0-9]{1,3})'
PATH_HITS="$(grep -rlE --exclude-dir=.git --exclude-dir=__pycache__ --exclude=check_sanitization.sh --exclude="$TERMS_BASENAME" "$PATH_PATTERN" . || true)"
if [[ -n "$PATH_HITS" ]]; then
  echo "[FAIL] Local absolute path or private IP found in:"
  echo "$PATH_HITS"
  exit 1
fi

echo "=== 3. Scanning private term list (local only, never committed) ==="
if [[ -f "$TERMS_FILE" ]]; then
  PATTERNS="$(grep -vE '^\s*(#|$)' "$TERMS_FILE" || true)"
  if [[ -n "$PATTERNS" ]]; then
    TERM_COUNT="$(printf '%s\n' "$PATTERNS" | wc -l | tr -d ' ')"
    HITS="$(grep -rliF --exclude-dir=.git --exclude-dir=__pycache__ \
            --exclude="$TERMS_BASENAME" -e "$PATTERNS" . || true)"
    if [[ -n "$HITS" ]]; then
      echo "[FAIL] Private term found in:"
      echo "$HITS"
      exit 1
    fi
    echo "[OK] Executed private-term scan ($TERM_COUNT terms checked, 0 hits)."
  fi
elif [[ "${SANITIZE_STRICT:-0}" == "1" ]]; then
  echo "[FAIL] $TERMS_FILE missing (SANITIZE_STRICT=1)."
  exit 1
else
  echo "[WARN] $TERMS_FILE not found; private-term scan skipped."
fi

echo "=== 4. Scanning for consecutive Unicode escape obfuscation ==="
ENC_HITS="$(grep -rlE --exclude-dir=.git --exclude-dir=__pycache__ --exclude=check_sanitization.sh --exclude="$TERMS_BASENAME" '(\\u[0-9a-fA-F]{4}.*){2,}' . || true)"
if [[ -n "$ENC_HITS" ]]; then
  echo "[FAIL] Consecutive \\uXXXX escape sequences found in:"
  echo "$ENC_HITS"
  exit 1
fi

echo "=== 5. Verifying private term list is untracked by git ==="
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  if git ls-files --error-unmatch "$TERMS_BASENAME" >/dev/null 2>&1; then
    echo "[FAIL] $TERMS_BASENAME is tracked by git!"
    exit 1
  fi
fi

echo "[PASS] Sanitization checks passed."
