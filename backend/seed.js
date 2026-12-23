/**
 * Idempotent demo data seed script (runs using least-privilege app_user).
 * Uses fictional `.test` emails (no real personal data).
 * Requires DEMO_USER_PASSWORD in environment (never hardcoded in Git).
 *
 * Usage:
 *   DEMO_USER_PASSWORD=... node seed.js
 */

const fs = require('fs');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
require('dotenv').config();

const REQUIRED_ENV = ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD', 'DEMO_USER_PASSWORD'];
const missing = REQUIRED_ENV.filter((key) => !process.env[key] || !String(process.env[key]).trim());
if (missing.length > 0) {
  console.error('Missing required environment variables:', missing.join(', '));
  process.exit(1);
}

const demoPassword = process.env.DEMO_USER_PASSWORD;
if (demoPassword.length < 8) {
  console.error('DEMO_USER_PASSWORD must be at least 8 characters long.');
  process.exit(1);
}

function buildSslConfig() {
  if (String(process.env.DB_SSL).toLowerCase() !== 'true') return false;
  const caPath = (process.env.DB_SSL_CA_PATH || '').trim();
  return caPath
    ? { rejectUnauthorized: true, ca: fs.readFileSync(caPath, 'utf8') }
    : { rejectUnauthorized: true };
}

const pool = new Pool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT, 10),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: buildSslConfig(),
});

const DEMO_ACCOUNTS = [
  {
    email: 'demo1@example.test',
    tasks: [
      {
        title: 'Hoàn thiện schema bảng users và tasks',
        description: 'Kiểm tra các ràng buộc PK, FK, UNIQUE, CHECK và tạo index.',
        due_date: '2026-12-26',
        completed: true,
      },
      {
        title: 'Cấu hình role app_user ít quyền',
        description: 'Chỉ cấp quyền SELECT, INSERT, UPDATE, DELETE cần thiết cho backend.',
        due_date: '2026-12-27',
        completed: true,
      },
      {
        title: 'Đóng gói Docker image frontend và backend',
        description: 'Dùng .dockerignore và gắn tag phiên bản v1.0, không dùng latest.',
        due_date: '2026-12-28',
        completed: true,
      },
      {
        title: 'Cấu hình biến môi trường từ .env.example',
        description: 'Đảm bảo không đưa mật khẩu, access key hoặc file .env lên Git.',
        due_date: '2026-12-28',
        completed: true,
      },
      {
        title: 'Thiết lập log và metric trên AWS CloudWatch',
        description: 'Theo dõi log ứng dụng, CPU, RAM và thiết lập retention 7 ngày.',
        due_date: '2026-12-30',
        completed: false,
      },
      {
        title: 'Chạy bộ kiểm thử T1–T7 trên URL công khai',
        description: 'Ghi nhận kết quả và chụp minh chứng đã che thông tin bí mật.',
        due_date: '2026-12-31',
        completed: false,
      },
      {
        title: 'Kiểm chứng sao lưu và khôi phục bằng pg_dump/pg_restore',
        description: 'Khôi phục sang database mới và đối chiếu dữ liệu từng bảng.',
        due_date: '2027-01-02',
        completed: false,
      },
      {
        title: 'Hoàn thiện báo cáo PDF, slide và video demo',
        description: 'Rà soát toàn bộ 11 mục checklist trước khi nộp bài.',
        due_date: '2027-01-05',
        completed: false,
      },
    ],
  },
  {
    email: 'demo2@example.test',
    tasks: [
      {
        title: 'Công việc riêng của tài khoản demo 2 (chưa xong)',
        description: 'Dùng để kiểm chứng user 1 không nhìn thấy dữ liệu của user 2.',
        due_date: '2027-01-03',
        completed: false,
      },
      {
        title: 'Công việc riêng của tài khoản demo 2 (đã xong)',
        description: 'Dữ liệu mẫu kiểm tra cách ly giữa các người dùng.',
        due_date: '2026-12-29',
        completed: true,
      },
    ],
  },
];

async function runSeed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const passwordHash = await bcrypt.hash(demoPassword, 10);

    for (const account of DEMO_ACCOUNTS) {
      await client.query(
        `INSERT INTO users (email, password_hash)
         VALUES ($1, $2)
         ON CONFLICT (email) DO NOTHING`,
        [account.email, passwordHash]
      );

      const userRes = await client.query('SELECT id FROM users WHERE email = $1', [account.email]);
      const userId = userRes.rows[0].id;

      const countRes = await client.query('SELECT count(*)::int AS cnt FROM tasks WHERE user_id = $1', [userId]);
      if (countRes.rows[0].cnt === 0) {
        for (const task of account.tasks) {
          await client.query(
            `INSERT INTO tasks (user_id, title, description, due_date, completed)
             VALUES ($1, $2, $3, $4, $5)`,
            [userId, task.title, task.description, task.due_date, task.completed]
          );
        }
        console.log(`Seeded ${account.tasks.length} tasks for ${account.email}`);
      } else {
        console.log(`Skipped ${account.email}: already has ${countRes.rows[0].cnt} tasks`);
      }
    }

    await client.query('COMMIT');
    console.log('Demo seed completed.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Seed failed:', err.code || err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

runSeed();
