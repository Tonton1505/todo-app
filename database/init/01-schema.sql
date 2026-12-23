-- ==============================================================================
-- Schema cơ sở dữ liệu ứng dụng quản lý công việc cá nhân (PostgreSQL 17)
-- Quan hệ: 1 user sở hữu nhiều task (users 1 -- N tasks)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS users (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email         text NOT NULL UNIQUE
                  CHECK (email = lower(btrim(email)) AND length(email) > 3 AND position('@' IN email) > 1),
    password_hash text NOT NULL
                  CHECK (length(password_hash) > 0),
    created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tasks (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title       text NOT NULL
                CHECK (length(btrim(title)) > 0 AND length(title) <= 200),
    description text NOT NULL DEFAULT ''
                CHECK (length(description) <= 2000),
    due_date    date NULL,
    completed   boolean NOT NULL DEFAULT false,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Index hỗ trợ truy vấn lọc công việc theo user và trạng thái / thời hạn
CREATE INDEX IF NOT EXISTS idx_tasks_user_completed ON tasks (user_id, completed);
CREATE INDEX IF NOT EXISTS idx_tasks_user_due_date  ON tasks (user_id, due_date);
