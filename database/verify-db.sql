-- ==============================================================================
-- Bộ truy vấn kiểm chứng Database (phục vụ báo cáo mục Cloud Database)
-- Chạy bằng psql trên DB lab/thực tế và lưu kết quả (KHÔNG lộ mật khẩu).
-- ==============================================================================

-- 1. Kiểm tra danh sách bảng & cấu trúc
\dt
\d users
\d tasks

-- 2. Kiểm tra role đang kết nối & quyền (chạy khi đăng nhập bằng app_user)
SELECT current_user, current_database();
SELECT rolname, rolsuper, rolcreatedb, rolcreaterole
FROM pg_roles
WHERE rolname IN ('app_user', 'db_admin')
ORDER BY rolname;

-- 3. Kiểm tra dữ liệu mẫu & phân tách theo user
SELECT u.email, count(t.id) AS total_tasks,
       count(*) FILTER (WHERE t.completed = false) AS chua_hoan_thanh,
       count(*) FILTER (WHERE t.completed = true)  AS da_hoan_thanh
FROM users AS u
LEFT JOIN tasks AS t ON t.user_id = u.id
GROUP BY u.email
ORDER BY u.email;

-- 4. Bài thử ràng buộc UNIQUE (kỳ vọng lỗi duplicate key)
-- INSERT INTO users (email, password_hash) VALUES ('demo1@example.test', 'test_hash');

-- 5. Bài thử ràng buộc CHECK title không chỉ gồm dấu cách (kỳ vọng lỗi check constraint)
-- INSERT INTO tasks (user_id, title)
-- SELECT id, '   ' FROM users WHERE email = 'demo1@example.test';

-- 6. Bài thử Transaction ROLLBACK (dữ liệu phải quay về trạng thái cũ sau ROLLBACK)
BEGIN;
UPDATE tasks
SET completed = NOT completed
WHERE id = (SELECT min(id) FROM tasks);
SELECT id, title, completed FROM tasks WHERE id = (SELECT min(id) FROM tasks);
ROLLBACK;
SELECT id, title, completed FROM tasks WHERE id = (SELECT min(id) FROM tasks);

-- 7. Quan sát kế hoạch thực thi EXPLAIN với index (user_id, completed)
EXPLAIN
SELECT id, title, description, due_date, completed
FROM tasks
WHERE user_id = (SELECT id FROM users WHERE email = 'demo1@example.test')
  AND completed = false;

-- 8. Kiểm tra số lượng kết nối hiện tại (monitoring DB)
SELECT datname, state, count(*)
FROM pg_stat_activity
GROUP BY datname, state
ORDER BY datname, state;

-- 9. Thử thách thêm (tùy chọn): truy vấn công việc quá hạn theo due_date
-- SELECT id, title, due_date
-- FROM tasks
-- WHERE user_id = (SELECT id FROM users WHERE email = 'demo1@example.test')
--   AND completed = false
--   AND due_date < CURRENT_DATE
-- ORDER BY due_date ASC;
