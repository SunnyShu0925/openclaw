#!/bin/bash
# Normal-EOF control: the same command with a payload that ends with EOF must
# still read the payload and reach the same downstream boundary.
set -uo pipefail
arm="$1"
work=$(mktemp -d /tmp/oc187522-eof.XXXXXX)
state="$work/state"; mkdir -p "$state"; chmod 700 "$state"
cd "$arm" || exit 99
printf 'console.log("control payload");\n' >"$work/payload.txt"
OPENCLAW_STATE_DIR="$state" HOME="$work/home" \
  node openclaw.mjs cron add myjob --agent main --script - --cron '0 0 * * *' <"$work/payload.txt" >"$work/out.log" 2>"$work/err.log"
echo "EOF_CONTROL exit=$? stdout=$(head -c 200 "$work/out.log" | tr '\n' ' ') stderr=$(grep -v SECURITY "$work/err.log" | head -c 160 | tr '\n' ' ')"
rm -rf "$work"
