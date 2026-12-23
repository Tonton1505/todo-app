#!/usr/bin/env bash
# ==============================================================================
# Script: load-test.sh
# Mục đích: Kiểm thử tải đồng thời thực tế (dùng xargs -P hoặc ApacheBench `ab`)
# Cách dùng:
#   ./scripts/load-test.sh http://<PUBLIC_IP>/health 200 10
# ==============================================================================
set -Eeuo pipefail

TARGET_URL="${1:-http://127.0.0.1/health}"
TOTAL_REQUESTS="${2:-200}"
CONCURRENCY="${3:-10}"

if ! [[ "$TOTAL_REQUESTS" =~ ^[0-9]+$ ]] || [ "$TOTAL_REQUESTS" -le 0 ]; then
  echo "ERROR: TOTAL_REQUESTS must be a positive integer." >&2
  exit 1
fi
if ! [[ "$CONCURRENCY" =~ ^[0-9]+$ ]] || [ "$CONCURRENCY" -le 0 ]; then
  echo "ERROR: CONCURRENCY must be a positive integer." >&2
  exit 1
fi

echo "=========================================================="
echo "LOAD TEST"
echo "Target URL   : ${TARGET_URL}"
echo "Total reqs   : ${TOTAL_REQUESTS}"
echo "Concurrency  : ${CONCURRENCY}"
echo "Started at   : $(date -Iseconds)"
echo "=========================================================="

TMP_FILE="$(mktemp)"
trap 'rm -f "$TMP_FILE"' EXIT

START_MS="$(date +%s%3N)"
seq 1 "$TOTAL_REQUESTS" | xargs -P "$CONCURRENCY" -I{} sh -c '
  curl -s -o /dev/null -w "%{http_code} %{time_total}\n" --max-time 10 "$1" || echo "000 10.0"
' _ "$TARGET_URL" > "$TMP_FILE"
END_MS="$(date +%s%3N)"

ELAPSED_MS="$(( END_MS - START_MS ))"
awk -v elapsed_ms="$ELAPSED_MS" -v total="$TOTAL_REQUESTS" '
  {
    code = $1
    t_ms = $2 * 1000
    if (code >= 200 && code < 300) ok++; else fail++
    sum += t_ms
    if (NR == 1 || t_ms < min) min = t_ms
    if (NR == 1 || t_ms > max) max = t_ms
    codes[code]++
  }
  END {
    sec = elapsed_ms / 1000.0
    rps = (sec > 0) ? (total / sec) : 0
    avg = (NR > 0) ? (sum / NR) : 0
    printf "Elapsed time : %.2f s\n", sec
    printf "HTTP 2xx     : %d / %d (%.2f%%)\n", ok, total, (ok * 100.0) / total
    printf "Non-2xx/Err  : %d\n", fail
    printf "Throughput   : %.2f req/s\n", rps
    printf "Latency (ms) : min=%.2f avg=%.2f max=%.2f\n", min, avg, max
    print  "Status codes :"
    for (c in codes) printf "  HTTP %s: %d\n", c, codes[c]
  }
' "$TMP_FILE"
echo "=========================================================="
