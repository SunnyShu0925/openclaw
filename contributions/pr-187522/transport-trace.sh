#!/bin/bash
set -u
arm="$1"
cd "$arm" || exit 1
fifo=$(mktemp -u /tmp/pt6.XXXX.fifo); mkfifo "$fifo"
exec 9<>"$fifo"        # 读写成对打开：既不阻塞，也保持 writer 存活
name="pj6-$$"
node openclaw.mjs cron add "$name" --agent main --script - --cron '0 0 * * *' < "$fifo" > /tmp/pj7.out 2> /tmp/pj7.err &
pid=$!
sleep 4
kill -INT $pid
sleep 0.3
printf 'console.log("late");\n' >&9
exec 9>&-
for i in $(seq 1 100); do kill -0 $pid 2>/dev/null || break; sleep 0.1; done
kill -0 $pid 2>/dev/null && { echo "STILL ALIVE"; kill -9 $pid; }
wait $pid 2>/dev/null; echo "exit=$?"
list=$(node openclaw.mjs cron list --json 2>/dev/null)
echo "$list" | grep -q "\"$name\"" && echo "MUTATION: gateway cron.add REQUESTED" || echo "MUTATION: none"
grep -v SECURITY /tmp/pj7.err | head -2
rm -f "$fifo"
