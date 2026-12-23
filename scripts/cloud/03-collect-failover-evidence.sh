#!/usr/bin/env bash
# Collect clean fault-tolerance evidence (nodes, pods, events) into a timestamped log file.
set -euo pipefail

NAMESPACE="${1:-todo-app}"
OUT_DIR="docs/cloud-hieu"
mkdir -p "${OUT_DIR}"
OUT_FILE="${OUT_DIR}/failover-log-aws-$(date +%Y%m%d_%H%M%S).txt"

{
  echo "=== AWS K8S FAILOVER EVIDENCE ($(date -u '+%Y-%m-%d %H:%M:%S UTC')) ==="
  echo ""
  echo "--- NODES ---"
  kubectl get nodes -o wide
  echo ""
  echo "--- PODS (${NAMESPACE}) ---"
  kubectl get pods -n "${NAMESPACE}" -o wide
  echo ""
  echo "--- SERVICES (${NAMESPACE}) ---"
  kubectl get svc -n "${NAMESPACE}"
  echo ""
  echo "--- RECENT EVENTS (${NAMESPACE}) ---"
  kubectl get events -n "${NAMESPACE}" --sort-by=.lastTimestamp | tail -n 30
} | tee "${OUT_FILE}"

echo "Saved evidence to: ${OUT_FILE}"
