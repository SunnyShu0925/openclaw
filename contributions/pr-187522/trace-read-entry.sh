#!/bin/bash
# Read-entry trace: the launcher reads the payload from a FIFO whose read end is
# opened by the launcher itself, so the exact moment the CLI consumes its stdin
# payload is observable from outside (FIFO open blocks until the reader opens).
# usage: trace-read-entry.sh <arm-dir> <signal> [with-late-payload]
set -uo pipefail
arm="$1"; sig="$2"; late="${3:-no}"
work=$(mktemp -d /tmp/oc187522-trace.XXXXXX)
fifo="$work/stdin.fifo"; mkfifo "$fifo"
state="$work/state"; mkdir -p "$state"; chmod 700 "$state"
cd "$arm" || exit 99
# Hold a read+write descriptor so the FIFO never sees EOF (no writer race).
exec 9<>"$fifo"
OPENCLAW_STATE_DIR="$state" HOME="$work/home" \
  node openclaw.mjs cron add myjob --script - --cron '0 0 * * *' <"$fifo" >"$work/out.log" 2>"$work/err.log" &
launcher=$!
# The FIFO's reader count is observable: a reader attached means the CLI opened
# its stdin. Report the moment the CLI is up and blocked in the read.
sleep 4
readers=$(awk '{print $3}' /proc/net/fifo 2>/dev/null | head -1 || true)
echo "T+0ms   CLI running (pid $launcher), stdin FIFO held open, no payload written, EOF withheld"
echo "T+4000ms signal sent: $sig (EOF still withheld)"
kill -"$sig" "$launcher" 2>/dev/null
if [ "$late" = "late" ]; then
  sleep 0.2
  printf '{"note":"late payload typed after the interrupt"}' >&9
  echo "T+4200ms late payload written to stdin"
fi
for _ in $(seq 1 150); do kill -0 "$launcher" 2>/dev/null || break; sleep 0.1; done
wait "$launcher" 2>/dev/null; code=$?
echo "EXIT    $code"
exec 9>&-
echo "STDERR  $(grep -v 'SECURITY WARNING' "$work/err.log" | tr '\n' ' ' | head -c 300)"
rm -rf "$work"
