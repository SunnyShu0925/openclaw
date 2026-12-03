#!/bin/bash
# One proof cell: start the built CLI reading stdin from a FIFO held open by a
# writer, then send SIGINT/SIGTERM and record exit code + time-to-exit.
# usage: run-cell.sh <label> <arm-dir> <signal> <command...>
set -uo pipefail
label="$1"; arm="$2"; sig="$3"; shift 3
work=$(mktemp -d /tmp/oc187522-cell.XXXXXX)
fifo="$work/stdin.fifo"
mkfifo "$fifo"
holder_log="$work/holder.log"
/home/code/github/contributions/pr-187522-evidence/proof/fifo-holder.sh "$fifo" >"$holder_log" 2>&1 &
holder=$!
for _ in $(seq 1 50); do grep -q HOLDER_READY "$holder_log" 2>/dev/null && break; sleep 0.1; done
state="$work/state"; mkdir -p "$state"; chmod 700 "$state"
cd "$arm" || exit 99
OPENCLAW_STATE_DIR="$state" HOME="$work/home" \
  node openclaw.mjs "$@" <"$fifo" >"$work/out.log" 2>"$work/err.log" &
launcher=$!
start=$(date +%s%3N)
sleep 4
kill -"$sig" "$launcher" 2>/dev/null
ended=""
for _ in $(seq 1 150); do
  if ! kill -0 "$launcher" 2>/dev/null; then ended=$(date +%s%3N); break; fi
  sleep 0.1
done
wait "$launcher" 2>/dev/null; code=$?
if [ -z "$ended" ]; then
  kill -9 "$launcher" 2>/dev/null; wait "$launcher" 2>/dev/null; code="TIMEOUT"
  delta=">15000"
else
  delta=$((ended - start))
fi
kill -9 "$holder" 2>/dev/null; wait "$holder" 2>/dev/null
echo "CELL $label: exit=$code timeToExit=${delta}ms"
echo "  OUT: $(head -c 300 "$work/out.log" | tr '\n' ' ')"
echo "  ERR: $(grep -v 'SECURITY WARNING' "$work/err.log" | head -c 300 | tr '\n' ' ')"
rm -rf "$work"
