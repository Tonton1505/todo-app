# Trien khai Todo App len Kubernetes (3 EC2 AWS — ap-south-1)

Bo manifest nay dung **dung 2 image Docker Hub cua Bao Minh** (`tonton15/todo-backend:v1.0`, `tonton15/todo-frontend:v1.0`) va `postgres:17-alpine`, **khong can sua code app hay rebuild image**.

## Cau truc file
- `00-namespace.yaml` — Namespace `todo-app`.
- `01-configmap.yaml` — Bien moi truong khong nhay cam (`DB_HOST=db`, `PORT=5000`, `AWS_REGION=ap-south-1`, ...).
- `02-secret.example.yaml` — File mau `Secret` (copy thanh `02-secret.yaml` tren `cp`, **da chan trong `.gitignore`**).
- `03-postgres.yaml` — `PV/PVC` luu tru ben vung (`/var/lib/todo-app/pgdata` tren `worker1`), `ConfigMap` init scripts (`01-schema.sql`, `02-app-user.sh`), `Deployment postgres:17-alpine`, `Service db:5432`.
- `04-backend.yaml` — `Deployment` 2 replicas (`podAntiAffinity` chia deu `worker1` & `worker2`), probes `/health`, `Service backend:5000`.
- `05-frontend.yaml` — `ConfigMap` override Nginx DNS resolver (`127.0.0.11` -> `10.96.0.10` CoreDNS), `Deployment` 2 replicas (`podAntiAffinity`), `Service frontend` **NodePort `30080`**.

## Cach trien khai tren Control Plane (`cp`)
```bash
# 1. Tao Secret that (TUYET DOI khong commit file nay)
cp k8s/02-secret.example.yaml k8s/02-secret.yaml
nano k8s/02-secret.yaml

# 2. Chay script deploy tu dong
chmod +x scripts/cloud/*.sh
./scripts/cloud/02-deploy-k8s-app.sh

# 3. Nap du lieu mau (gui rieng mat khau demo cho nhom, khong dua len Git)
kubectl exec -n todo-app deploy/backend -- env DEMO_USER_PASSWORD='<mat_khau_demo_moi>' node seed.js
```

## Kiem tra nhanh
```bash
kubectl get nodes -o wide
kubectl get pods -n todo-app -o wide
kubectl get svc -n todo-app
curl -s http://127.0.0.1:30080/health || curl -s http://localhost:30080/health
```
Truy cap tu Internet: `http://<PUBLIC_IP_WORKER1>:30080` (hoac `worker2:30080`).

## Don dep sau khi cham
```bash
kubectl delete namespace todo-app
kubectl delete pv todo-pgdata-pv
```
Sau do Stop / Terminate 3 EC2 (`cp`, `worker1`, `worker2`) tren AWS Console (`ap-south-1`).
