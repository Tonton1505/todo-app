#!/usr/bin/env bash
# ==============================================================================
# Script: backup-restore-db.sh
# Mục đích: Sao lưu và kiểm chứng khôi phục PostgreSQL 17 bằng pg_dump / pg_restore
# Hỗ trợ cả 2 môi trường:
#   - Local Docker Compose : backup | verify-restore <file.dump>
#   - Cloud Kubernetes     : k8s-backup | k8s-verify-restore <file.dump>
# (KHÔNG dùng cờ -t khi xuất binary dump.)
# ==============================================================================
set -Eeuo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
K8S_NAMESPACE="${K8S_NAMESPACE:-todo-app}"
TIMESTAMP="$(date +"%Y%m%d_%H%M%S")"

usage() {
  cat >&2 <<EOF
Usage:
  $0 backup
  $0 verify-restore <backup_file.dump>
  $0 k8s-backup
  $0 k8s-verify-restore <backup_file.dump>
EOF
  exit 1
}

ensure_docker_db() {
  if ! docker compose ps --status running db --quiet | grep -q .; then
    echo "ERROR: Docker Compose service 'db' is not running." >&2
    exit 1
  fi
  DB_ADMIN="$(docker compose exec -T db printenv POSTGRES_USER | tr -d '\r')"
  DB_NAME="$(docker compose exec -T db printenv POSTGRES_DB | tr -d '\r')"
}

ensure_k8s_db() {
  if ! command -v kubectl >/dev/null 2>&1; then
    echo "ERROR: kubectl is not installed." >&2
    exit 1
  fi
  if ! kubectl get deploy db -n "$K8S_NAMESPACE" >/dev/null 2>&1; then
    echo "ERROR: Deployment 'db' not found in namespace '${K8S_NAMESPACE}'." >&2
    exit 1
  fi
  DB_ADMIN="$(kubectl exec -n "$K8S_NAMESPACE" deploy/db -- printenv POSTGRES_USER | tr -d '\r')"
  DB_NAME="$(kubectl exec -n "$K8S_NAMESPACE" deploy/db -- printenv POSTGRES_DB | tr -d '\r')"
}

verify_restore() {
  local mode="$1"
  local dump_file="$2"
  local restore_db="${DB_NAME}_restore_${TIMESTAMP}"

  run_exec() {
    if [ "$mode" = "k8s" ]; then
      kubectl exec -i -n "$K8S_NAMESPACE" deploy/db -- "$@"
    else
      docker compose exec -T db "$@"
    fi
  }

  echo ">>> Creating fresh target database '${restore_db}'..."
  run_exec createdb -U "$DB_ADMIN" "$restore_db"

  echo ">>> Restoring dump into '${restore_db}' and measuring duration..."
  local start_ns end_ns elapsed_ms
  start_ns="$(date +%s%N)"
  run_exec pg_restore -U "$DB_ADMIN" -d "$restore_db" --exit-on-error < "$dump_file"
  end_ns="$(date +%s%N)"
  elapsed_ms="$(( (end_ns - start_ns) / 1000000 ))"

  echo ">>> Restore completed in ${elapsed_ms} ms."
  echo ">>> Comparing table row counts and MD5 checksums between '${DB_NAME}' and '${restore_db}':"

  for table in users tasks; do
    local src_count dst_count src_hash dst_hash
    src_count="$(run_exec psql -U "$DB_ADMIN" -d "$DB_NAME" -Atc "SELECT count(*) FROM ${table};" | tr -d '\r')"
    dst_count="$(run_exec psql -U "$DB_ADMIN" -d "$restore_db" -Atc "SELECT count(*) FROM ${table};" | tr -d '\r')"
    src_hash="$(run_exec psql -U "$DB_ADMIN" -d "$DB_NAME" -Atc "SELECT md5(COALESCE(string_agg(row_to_json(t)::text, ',' ORDER BY t.id), '')) FROM ${table} t;" | tr -d '\r')"
    dst_hash="$(run_exec psql -U "$DB_ADMIN" -d "$restore_db" -Atc "SELECT md5(COALESCE(string_agg(row_to_json(t)::text, ',' ORDER BY t.id), '')) FROM ${table} t;" | tr -d '\r')"

    echo "  Table '${table}': source_rows=${src_count}, restore_rows=${dst_count}, source_md5=${src_hash}, restore_md5=${dst_hash}"
    if [ "$src_count" != "$dst_count" ] || [ "$src_hash" != "$dst_hash" ]; then
      echo "ERROR: Verification mismatch on table '${table}'!" >&2
      exit 1
    fi
  done

  echo ">>> Verifying schema structure on '${restore_db}':"
  run_exec psql -U "$DB_ADMIN" -d "$restore_db" -c "\dt" -c "\d users" -c "\d tasks"

  echo "OK: Restore verification passed on '${restore_db}' (${elapsed_ms} ms)."
  echo "Limits: Tested within the same PostgreSQL cluster (does NOT verify full host loss, PITR, off-site backup, or automatic failover)."
  if [ "$mode" = "k8s" ]; then
    echo "Cleanup temp DB when done: kubectl exec -n ${K8S_NAMESPACE} deploy/db -- dropdb -U ${DB_ADMIN} ${restore_db}"
  else
    echo "Cleanup temp DB when done: docker compose exec db dropdb -U ${DB_ADMIN} ${restore_db}"
  fi
}

ACTION="${1:-}"
case "$ACTION" in
  backup)
    ensure_docker_db
    mkdir -p "$BACKUP_DIR"
    DUMP_FILE="${BACKUP_DIR}/${DB_NAME}_${TIMESTAMP}.dump"
    echo ">>> [Docker Compose] Backing up '${DB_NAME}' with pg_dump -Fc (no -t)..."
    docker compose exec -T db pg_dump -U "$DB_ADMIN" -d "$DB_NAME" -Fc > "$DUMP_FILE"
    [ -s "$DUMP_FILE" ] || { echo "ERROR: Dump file is empty." >&2; rm -f "$DUMP_FILE"; exit 1; }
    echo "OK: Backup saved to ${DUMP_FILE}"
    ls -lh "$DUMP_FILE"
    echo "Note: pg_dump backs up a single database only (not cluster-wide roles/config). Do NOT commit .dump files."
    ;;

  verify-restore)
    DUMP_FILE="${2:-}"
    [ -n "$DUMP_FILE" ] && [ -f "$DUMP_FILE" ] || { echo "ERROR: Valid .dump file path is required." >&2; usage; }
    ensure_docker_db
    verify_restore "docker" "$DUMP_FILE"
    ;;

  k8s-backup)
    ensure_k8s_db
    mkdir -p "$BACKUP_DIR"
    DUMP_FILE="${BACKUP_DIR}/${DB_NAME}_k8s_${TIMESTAMP}.dump"
    echo ">>> [Kubernetes ${K8S_NAMESPACE}] Backing up '${DB_NAME}' with pg_dump -Fc (no -t)..."
    kubectl exec -i -n "$K8S_NAMESPACE" deploy/db -- pg_dump -U "$DB_ADMIN" -d "$DB_NAME" -Fc > "$DUMP_FILE"
    [ -s "$DUMP_FILE" ] || { echo "ERROR: Dump file is empty." >&2; rm -f "$DUMP_FILE"; exit 1; }
    echo "OK: Backup saved to ${DUMP_FILE}"
    ls -lh "$DUMP_FILE"
    echo "Note: pg_dump backs up a single database only (not cluster-wide roles/config). Do NOT commit .dump files."
    ;;

  k8s-verify-restore)
    DUMP_FILE="${2:-}"
    [ -n "$DUMP_FILE" ] && [ -f "$DUMP_FILE" ] || { echo "ERROR: Valid .dump file path is required." >&2; usage; }
    ensure_k8s_db
    verify_restore "k8s" "$DUMP_FILE"
    ;;

  *)
    usage
    ;;
esac
