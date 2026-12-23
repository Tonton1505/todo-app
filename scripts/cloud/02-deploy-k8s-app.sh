#!/usr/bin/env bash
# Deploy Todo App onto the 3-node AWS EC2 Kubernetes cluster.
# Run from the repository root on the Control Plane node (cp).
set -euo pipefail

NAMESPACE="todo-app"

if [ ! -f "k8s/02-secret.yaml" ]; then
  echo "ERROR: Missing k8s/02-secret.yaml." >&2
  echo "Copy k8s/02-secret.example.yaml to k8s/02-secret.yaml and set real passwords first." >&2
  exit 1
fi

echo ">>> [1/6] Applying Namespace and ConfigMap..."
kubectl apply -f k8s/00-namespace.yaml
kubectl apply -f k8s/01-configmap.yaml

echo ">>> [2/6] Creating PostgreSQL init scripts ConfigMap from database/init/..."
kubectl create configmap postgres-init-scripts \
  --from-file=01-schema.sql=database/init/01-schema.sql \
  --from-file=02-app-user.sh=database/init/02-app-user.sh \
  -n "${NAMESPACE}" \
  --dry-run=client -o yaml | kubectl apply -f -

echo ">>> [3/6] Applying Secret..."
kubectl apply -f k8s/02-secret.yaml

echo ">>> [4/6] Deploying PostgreSQL (with PV/PVC)..."
kubectl apply -f k8s/03-postgres.yaml
kubectl rollout status deployment/db -n "${NAMESPACE}" --timeout=180s

echo ">>> [5/6] Deploying Backend (2 replicas) and Frontend (2 replicas, NodePort 30080)..."
kubectl apply -f k8s/04-backend.yaml
kubectl rollout status deployment/backend -n "${NAMESPACE}" --timeout=180s
kubectl apply -f k8s/05-frontend.yaml
kubectl rollout status deployment/frontend -n "${NAMESPACE}" --timeout=180s

echo ">>> [6/6] Cluster deployment summary:"
kubectl get nodes -o wide
kubectl get pods -n "${NAMESPACE}" -o wide
kubectl get svc -n "${NAMESPACE}"
