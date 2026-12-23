# Minh chứng thực nghiệm & kiểm chứng Database (Phần A)

> **Môi trường thực thi:** **LOCAL — Docker Desktop (`postgres:17-alpine`, PostgreSQL `17.12`)**, chạy qua `docker-compose.yml` (KHÔNG phải AWS EC2 / Managed RDS).
> **Thời điểm chạy:** `2026-12-24T00:58:01+07:00` (UTC+7).
> **Ghi chú bảo mật:** Đã rà soát toàn bộ log bên dưới — không chứa mật khẩu thật, access key, token JWT hay connection string đầy đủ.

---

## 1. Phiên bản & Cấu trúc bảng (`\dt`, `\d users`, `\d tasks`)

```text
psql (PostgreSQL) 17.12

         List of relations
 Schema | Name  | Type  |  Owner
--------+-------+-------+----------
 public | tasks | table | db_admin
 public | users | table | db_admin
(2 rows)

                                      Table "public.users"
    Column     |           Type           | Collation | Nullable |           Default
---------------+--------------------------+-----------+----------+------------------------------
 id            | bigint                   |           | not null | generated always as identity
 email         | text                     |           | not null |
 password_hash | text                     |           | not null |
 created_at    | timestamp with time zone |           | not null | now()
Indexes:
    "users_pkey" PRIMARY KEY, btree (id)
    "users_email_key" UNIQUE CONSTRAINT, btree (email)
Check constraints:
    "users_email_check" CHECK (email = lower(btrim(email)) AND length(email) > 3 AND POSITION(('@'::text) IN (email)) > 1)
    "users_password_hash_check" CHECK (length(password_hash) > 0)
Referenced by:
    TABLE "tasks" CONSTRAINT "tasks_user_id_fkey" FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE

                                     Table "public.tasks"
   Column    |           Type           | Collation | Nullable |           Default
-------------+--------------------------+-----------+----------+------------------------------
 id          | bigint                   |           | not null | generated always as identity
 user_id     | bigint                   |           | not null |
 title       | text                     |           | not null |
 description | text                     |           | not null | ''::text
 due_date    | date                     |           |          |
 completed   | boolean                  |           | not null | false
 created_at  | timestamp with time zone |           | not null | now()
 updated_at  | timestamp with time zone |           | not null | now()
Indexes:
    "tasks_pkey" PRIMARY KEY, btree (id)
    "idx_tasks_user_completed" btree (user_id, completed)
    "idx_tasks_user_due_date" btree (user_id, due_date)
Check constraints:
    "tasks_description_check" CHECK (length(description) <= 2000)
    "tasks_title_check" CHECK (length(btrim(title)) > 0 AND length(title) <= 200)
Foreign-key constraints:
    "tasks_user_id_fkey" FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
```

---

## 2. Phân quyền tài khoản ứng dụng ít quyền (`app_user`)

```text
 rolname  | rolsuper | rolcreatedb | rolcreaterole | rolcanlogin
----------+----------+-------------+---------------+-------------
 app_user | f        | f           | f             | t
 db_admin | t        | t           | t             | t
(2 rows)

 grantee  | table_name | privilege_type
----------+------------+----------------
 app_user | tasks      | DELETE
 app_user | tasks      | INSERT
 app_user | tasks      | SELECT
 app_user | tasks      | UPDATE
 app_user | users      | DELETE
 app_user | users      | INSERT
 app_user | users      | SELECT
 app_user | users      | UPDATE
(8 rows)

 app_user_can_create_in_public | app_user_can_use_public
-------------------------------+-------------------------
 f                             | t
(1 row)
```

- Kết luận: `app_user` **không** phải superuser, **không** được tạo DB/role, **không** có quyền `CREATE` trong schema `public`; chỉ có `USAGE` và `SELECT/INSERT/UPDATE/DELETE` trên `users`, `tasks` (kèm quyền dùng sequence).

---

## 3. Dữ liệu mẫu (chỉ dùng email giả đuôi `.test`)

```text
       email        | total_tasks | chua_hoan_thanh | da_hoan_thanh
--------------------+-------------+-----------------+---------------
 demo1@example.test |           8 |               5 |             3
 demo2@example.test |           2 |               1 |             1
(2 rows)
```

*(Ghi chú: thời điểm chạy script kiểm chứng này, trạng thái 1 task đã được thay đổi khi kiểm thử giao diện local trước đó — tổng số vẫn là `8 + 2 = 10` task trên 2 tài khoản.)*

---

## 4. Kiểm thử ràng buộc `UNIQUE` và `CHECK` (chạy bằng `app_user`)

### 4.1. Chèn trùng email (`UNIQUE`) — mã lỗi `23505`
```text
ERROR:  duplicate key value violates unique constraint "users_email_key"
DETAIL:  Key (email)=(demo1@example.test) already exists.
```

### 4.2. Chèn `title` toàn dấu cách (`'   '`) (`CHECK`) — mã lỗi `23514`
```text
ERROR:  new row for relation "tasks" violates check constraint "tasks_title_check"
DETAIL:  Failing row contains (14, 1,    , , null, f, 2026-12-23 17:58:03.64723+00, 2026-12-23 17:58:03.64723+00).
```

- Kết luận: Cả 2 ràng buộc phía database đều chặn đúng dữ liệu sai, kể cả khi bị ghi trực tiếp không qua backend.

---

## 5. Kiểm thử Transaction (`BEGIN` / `UPDATE` / `ROLLBACK` bằng `app_user`)

```text
 current_user | current_database
--------------+------------------
 app_user     | tododb
(1 row)

 id |              title              | before_tx
----+---------------------------------+-----------
  2 | Cấu hình role app_user ít quyền | t
(1 row)

BEGIN
UPDATE 1
 id |              title              | inside_tx
----+---------------------------------+-----------
  2 | Cấu hình role app_user ít quyền | f
(1 row)

ROLLBACK
 id |              title              | after_rollback
----+---------------------------------+----------------
  2 | Cấu hình role app_user ít quyền | t
(1 row)
```

- Kết luận: Trong transaction `completed` đổi từ `t` sang `f`; sau `ROLLBACK` quay về đúng `t`.

---

## 6. Kiểm tra Index & Kế hoạch thực thi (`EXPLAIN`)

```text
EXPLAIN
SELECT id, title, description, due_date, completed
FROM tasks
WHERE user_id = (SELECT id FROM users WHERE email = 'demo1@example.test')
  AND completed = false;

                                      QUERY PLAN
---------------------------------------------------------------------------------------
 Bitmap Heap Scan on tasks  (cost=12.34..17.68 rows=2 width=77)
   Recheck Cond: ((user_id = (InitPlan 1).col1) AND (NOT completed))
   InitPlan 1
     ->  Index Scan using users_email_key on users  (cost=0.15..8.17 rows=1 width=8)
           Index Cond: (email = 'demo1@example.test'::text)
   ->  Bitmap Index Scan on idx_tasks_user_completed  (cost=0.00..4.17 rows=2 width=0)
         Index Cond: ((user_id = (InitPlan 1).col1) AND (completed = false))
(7 rows)
```

- Kết luận: Truy vấn sử dụng đúng `users_email_key` và `idx_tasks_user_completed` (với bảng nhỏ, chi phí quét tuần tự và index có thể gần nhau; khi dữ liệu lớn cần đo lại với `EXPLAIN ANALYZE`).

---

## 7. Kiểm chứng lưu bền vững (dừng & xóa container `db`, giữ named volume `pgdata`)

- **Trước khi xóa container `db`:**
  ```text
    tbl  | rows |             checksum
  -------+------+----------------------------------
   users |    2 | 9ddab5b43524ad7c11ec3a56b322bad0
   tasks |   10 | f40ebb86dec56805c266ddf658daccf0
  ```
- **Thao tác:** `docker compose stop db` → `docker compose rm -f db` → `docker compose up -d --wait db` (container mới gắn lại cùng named volume `pgdata`).
- **Sau khi tạo lại container `db`:**
  ```text
    tbl  | rows |             checksum
  -------+------+----------------------------------
   users |    2 | 9ddab5b43524ad7c11ec3a56b322bad0
   tasks |   10 | f40ebb86dec56805c266ddf658daccf0
  ```
- Kết luận: Số dòng và MD5 checksum trùng khớp tuyệt đối 100%. *(Lưu ý: volume độc lập với vòng đời container, nhưng không thay thế backup nếu mất ổ đĩa hoặc toàn máy chủ.)*

---

## 8. Sao lưu & Khôi phục (`scripts/backup-restore-db.sh`)

- **Sao lưu:** `pg_dump -U "$DB_ADMIN" -d "$DB_NAME" -Fc > backups/tododb_20261224_005812.dump` (không dùng `-t`), dung lượng **`7.6K`**.
- **Khôi phục:** `createdb` database đích mới `tododb_restore_20261224_005814` → `pg_restore --exit-on-error`.
- **Thời gian khôi phục đo được:** **`495 ms`** (chỉ có ý nghĩa tham chiếu trên tập dữ liệu mẫu rất nhỏ trong cùng cụm).
- **Đối chiếu sau khôi phục:**
  ```text
  Table 'users': source_rows=2,  restore_rows=2,  source_md5=9ddab5b43524ad7c11ec3a56b322bad0, restore_md5=9ddab5b43524ad7c11ec3a56b322bad0
  Table 'tasks': source_rows=10, restore_rows=10, source_md5=f40ebb86dec56805c266ddf658daccf0, restore_md5=f40ebb86dec56805c266ddf658daccf0
  ```
- Đã kiểm tra lại cấu trúc `\dt`, `\d users`, `\d tasks` (đủ PK, FK, UNIQUE, CHECK, 2 index). Sau khi kiểm chứng đã `dropdb tododb_restore_20261224_005814` và xóa file dump tạm (không lưu `.dump` vào Git).
- **Giới hạn thử nghiệm:**
  - `pg_dump` chỉ sao lưu **1 database** (`tododb`), **không** sao lưu role toàn cụm (`app_user`, `db_admin`) hay cấu hình `postgresql.conf`/`pg_hba.conf`.
  - Việc khôi phục vào database mới **trong cùng cụm PostgreSQL** **chưa** kiểm chứng mất toàn bộ máy chủ, **PITR** (Point-in-Time Recovery với WAL), backup lưu trữ từ xa (off-site) hay tự động failover.

---

## 9. Thử kết nối bằng sai mật khẩu DB (không lộ secret)

- **Cấu hình `pg_hba.conf` hiện tại:**
  ```text
  local   all             all                                     trust
  host    all             all             127.0.0.1/32            trust
  host    all             all             ::1/128                 trust
  host    all             all             all                     scram-sha-256
  ```
  - *Phát hiện thực tế:* kết nối loopback `127.0.0.1` **bên trong container `db`** dùng `trust` mặc định của image `postgres:17-alpine`, nên chỉ dùng để thao tác quản trị nội bộ trong container.
  - Mọi kết nối **qua mạng Docker `app_net`** (ví dụ từ `backend` → `db:5432`) đều áp dụng **`scram-sha-256`**.
- **Kết quả kết nối sai mật khẩu từ mạng `app_net` bằng client `pg` của image `tonton15/todo-backend:v1.0`:**
  ```json
  {"event":"auth_check_failed","code":"28P01","leaked":false}
  ```
- Kết luận: Xác thực thất bại đúng mã lỗi PostgreSQL **`28P01` (`invalid_password`)** và log **không lộ mật khẩu (`leaked: false`)**.

---

## 10. Giám sát Database, Dung lượng & Công thức Connection Pool

```text
 max_connections
-----------------
 100
(1 row)

 datname | state  | count
---------+--------+-------
 tododb  | active |     1
 tododb  | idle   |     1
         |        |     5
(3 rows)

 datname | db_size
---------+---------
 tododb  | 7806 kB
(1 row)

 table_name | total_size
------------+------------
 tasks      | 64 kB
 users      | 48 kB
(2 rows)
```

- **Công thức tính tổng kết nối pool:**
  `tổng kết nối tối đa của app = số instance backend × DB_POOL_MAX` = `1 × 10 = 10` kết nối (cộng thêm kết nối quản trị/backup/migration), rất nhỏ so với `max_connections = 100`. Khi tăng số instance backend cần tính lại tổng kết nối này.

### Bảng 6 tín hiệu giám sát Database (theo tài liệu *Cloud Database* mục 13.1)

| Tín hiệu | Câu hỏi cần trả lời | Trạng thái hiện tại (Local) | Kế hoạch khi chạy trên Cloud (EC2) |
| :--- | :--- | :--- | :--- |
| **Query latency** | Truy vấn nào chậm, lúc nào chậm? | Backend log `durationMs` từng HTTP request (local `/health` ~1–3 ms) | Theo dõi qua `kubectl logs -n todo-app -l app=backend` (hoặc export CloudWatch) |
| **Connections** | Có gần chạm giới hạn `max_connections` không? | Đã kiểm chứng `pg_stat_activity` (`1 active`, `1 idle` / giới hạn `100`) | Chạy `kubectl exec -n todo-app deploy/db -- psql ...` khi load test |
| **CPU / RAM** | Tài nguyên có tăng cùng tải không? | Chưa đo trên Cloud (local `docker stats` chỉ mang tính tham khảo) | Theo dõi `CPUUtilization` / `NetworkIn` / `NetworkOut` trên AWS CloudWatch (3 EC2 `ap-south-1`) |
| **Storage / I/O** | Còn bao nhiêu dung lượng? | `tododb = 7806 kB` (`tasks = 64 kB`, `users = 48 kB`) | Kiểm tra ổ EBS `worker1` (`15 GiB gp3`, PVC `2Gi` `hostPath`) và `pg_database_size` |
| **Backup / restore** | Lần sao lưu & kiểm chứng gần nhất? | Đã test `pg_dump -Fc` (`7.6K`) & `pg_restore` (`495 ms`, khớp MD5) | Chạy `./scripts/backup-restore-db.sh k8s-backup` & `k8s-verify-restore` |
| **Chi phí** | Tài nguyên nào đang chạy hoặc còn giữ lại? | `$0` (chạy trên máy local) | Theo dõi AWS Billing / Budget Alert (`$1/$3/$5`), `Stop` 3 EC2 khi không test/chấm |

> **Lưu ý khi chạy lại trên Kubernetes cloud (`ap-south-1`):** thay `docker compose exec -T db` bằng `kubectl exec -i -n todo-app deploy/db --`, hoặc dùng trực tiếp `./scripts/backup-restore-db.sh k8s-backup` và `k8s-verify-restore <file.dump>`.
