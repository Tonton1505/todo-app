#!/usr/bin/env bash
# ==============================================================================
# Build (và tùy chọn push) Docker images theo tag phiên bản (KHÔNG dùng `latest`).
# Cách dùng:
#   ./scripts/build-and-push.sh <dockerhub_user> <version_tag> [--push]
# Ví dụ:
#   ./scripts/build-and-push.sh tonton15 v1.0
#   ./scripts/build-and-push.sh tonton15 v1.0 --push
# ==============================================================================
set -Eeuo pipefail

DOCKER_USER="${1:-tonton15}"
IMAGE_TAG="${2:-v1.0}"
PUSH_FLAG="${3:-}"

if [ "$IMAGE_TAG" = "latest" ]; then
  echo "ERROR: Do not use the 'latest' tag. Specify a version tag such as v1.0." >&2
  exit 1
fi

BACKEND_IMAGE="${DOCKER_USER}/todo-backend:${IMAGE_TAG}"
FRONTEND_IMAGE="${DOCKER_USER}/todo-frontend:${IMAGE_TAG}"

echo ">>> Building ${BACKEND_IMAGE}..."
docker build -t "$BACKEND_IMAGE" ./backend

echo ">>> Building ${FRONTEND_IMAGE}..."
docker build --build-arg VITE_API_BASE_URL=/api -t "$FRONTEND_IMAGE" ./frontend

echo "OK: Built images:"
docker images --format "  {{.Repository}}:{{.Tag}} ({{.Size}})" | grep -E "^  ${DOCKER_USER}/todo-(backend|frontend):${IMAGE_TAG} " || true

if [ "$PUSH_FLAG" = "--push" ]; then
  echo ">>> Pushing images to registry..."
  docker push "$BACKEND_IMAGE"
  docker push "$FRONTEND_IMAGE"
  echo "OK: Pushed ${BACKEND_IMAGE} and ${FRONTEND_IMAGE}."
fi
