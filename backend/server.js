/**
 * Personal Task Management API
 * Stack: Node.js (Express) + PostgreSQL 17
 * Features:
 *   - Register / Login (bcryptjs + JWT)
 *   - User-scoped CRUD for tasks (title, description, due_date, completed)
 *   - Status filter (?completed=true|false)
 *   - Real /health check against PostgreSQL
 *   - Structured request logging without exposing secrets
 */

const fs = require('fs');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
require('dotenv').config();

// ==============================================================================
// 1. ENVIRONMENT VALIDATION (NO HARDCODED SECRETS)
// ==============================================================================
const REQUIRED_ENV = [
  'DB_HOST',
  'DB_PORT',
  'DB_NAME',
  'DB_USER',
  'DB_PASSWORD',
  'JWT_SECRET',
];

const missingEnv = REQUIRED_ENV.filter((key) => !process.env[key] || !String(process.env[key]).trim());
if (missingEnv.length > 0) {
  console.error(JSON.stringify({
    level: 'error',
    event: 'missing_env',
    variables: missingEnv,
    message: 'Required environment variables are missing.',
  }));
  process.exit(1);
}

const PORT = parseInt(process.env.PORT, 10) || 5000;
const DB_PORT = parseInt(process.env.DB_PORT, 10);
if (Number.isNaN(DB_PORT) || DB_PORT <= 0 || DB_PORT > 65535) {
  console.error(JSON.stringify({
    level: 'error',
    event: 'invalid_env',
    variable: 'DB_PORT',
    message: 'DB_PORT must be a valid TCP port.',
  }));
  process.exit(1);
}

const JWT_SECRET = process.env.JWT_SECRET;
if (JWT_SECRET.length < 16) {
  console.error(JSON.stringify({
    level: 'error',
    event: 'invalid_env',
    variable: 'JWT_SECRET',
    message: 'JWT_SECRET must be at least 16 characters long.',
  }));
  process.exit(1);
}
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '1d';
const DB_POOL_MAX = parseInt(process.env.DB_POOL_MAX, 10) || 10;

// Optional TLS configuration for managed PostgreSQL (e.g., AWS RDS)
function buildSslConfig() {
  if (String(process.env.DB_SSL).toLowerCase() !== 'true') {
    return false;
  }
  const caPath = (process.env.DB_SSL_CA_PATH || '').trim();
  if (caPath) {
    return {
      rejectUnauthorized: true,
      ca: fs.readFileSync(caPath, 'utf8'),
    };
  }
  return { rejectUnauthorized: true };
}

const pool = new Pool({
  host: process.env.DB_HOST,
  port: DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  max: DB_POOL_MAX,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  ssl: buildSslConfig(),
});

pool.on('error', (err) => {
  console.error(JSON.stringify({
    timestamp: new Date().toISOString(),
    level: 'error',
    event: 'db_pool_error',
    code: err.code || null,
    message: 'Idle PostgreSQL client encountered an error.',
  }));
});

// ==============================================================================
// 2. HELPERS & VALIDATION
// ==============================================================================
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function normalizeEmail(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_REGEX.test(dateStr)) return false;
  const [year, month, day] = dateStr.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function parsePositiveId(rawId) {
  if (typeof rawId !== 'string' || !/^\d+$/.test(rawId)) return null;
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return id;
}

function signToken(user) {
  return jwt.sign(
    { sub: String(user.id), email: user.email },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

function formatTask(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    due_date: row.due_date || null,
    completed: row.completed,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

// Structured log helper (never logs secrets, passwords, tokens, or connection strings)
function logEvent(level, payload) {
  const entry = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    ...payload,
  });
  if (level === 'error') {
    console.error(entry);
  } else if (level === 'warn') {
    console.warn(entry);
  } else {
    console.log(entry);
  }
}

// ==============================================================================
// 3. EXPRESS APP & MIDDLEWARES
// ==============================================================================
const app = express();
app.disable('x-powered-by');

// Enable CORS only when explicitly configured (same-origin Nginx proxy needs no wildcard CORS)
const corsOrigin = (process.env.CORS_ORIGIN || '').trim();
if (corsOrigin) {
  const origins = corsOrigin.split(',').map((item) => item.trim()).filter(Boolean);
  app.use(cors({ origin: origins }));
}

app.use(express.json({ limit: '100kb' }));

// Request logger (logs path without query string to avoid accidental sensitive params)
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    logEvent(res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info', {
      event: 'http_request',
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Date.now() - start,
    });
  });
  next();
});

// Authentication middleware
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' });
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Token xác thực không hợp lệ.' });
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const userId = parsePositiveId(String(payload.sub || ''));
    if (!userId) {
      return res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
    }
    req.user = { id: userId, email: payload.email };
    return next();
  } catch {
    return res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ.' });
  }
}

// ==============================================================================
// 4. HEALTH CHECK (CHECKS REAL DATABASE CONNECTIVITY, NO SENSITIVE DATA)
// ==============================================================================
app.get(['/health', '/api/health'], async (req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.status(200).json({
      status: 'ok',
      database: 'connected',
    });
  } catch (err) {
    logEvent('error', {
      event: 'healthcheck_failed',
      code: err.code || null,
    });
    return res.status(503).json({
      status: 'error',
      database: 'disconnected',
    });
  }
});

// ==============================================================================
// 5. AUTH ENDPOINTS (/api/auth/register, /api/auth/login, /api/auth/me)
// ==============================================================================
app.post('/api/auth/register', async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!EMAIL_REGEX.test(email) || email.length > 254) {
      return res.status(400).json({ error: 'Email không hợp lệ.' });
    }
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Mật khẩu phải có từ 8 đến 128 ký tự.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, created_at',
      [email, passwordHash]
    );

    const user = result.rows[0];
    const token = signToken(user);

    logEvent('info', { event: 'user_registered', userId: user.id });

    return res.status(201).json({
      token,
      user: { id: user.id, email: user.email },
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Email này đã được đăng ký.' });
    }
    logEvent('error', { event: 'register_failed', code: err.code || null });
    return res.status(500).json({ error: 'Không thể tạo tài khoản. Vui lòng thử lại.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      return res.status(400).json({ error: 'Vui lòng nhập đầy đủ email và mật khẩu.' });
    }

    const result = await pool.query(
      'SELECT id, email, password_hash FROM users WHERE email = $1',
      [email]
    );

    if (result.rowCount === 0) {
      return res.status(401).json({ error: 'Email hoặc mật khẩu không đúng.' });
    }

    const user = result.rows[0];
    const passwordMatched = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatched) {
      return res.status(401).json({ error: 'Email hoặc mật khẩu không đúng.' });
    }

    const token = signToken(user);
    logEvent('info', { event: 'user_logged_in', userId: user.id });

    return res.status(200).json({
      token,
      user: { id: user.id, email: user.email },
    });
  } catch (err) {
    logEvent('error', { event: 'login_failed', code: err.code || null });
    return res.status(500).json({ error: 'Không thể đăng nhập. Vui lòng thử lại.' });
  }
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  try {
    const result = await pool.query('SELECT id, email FROM users WHERE id = $1', [req.user.id]);
    if (result.rowCount === 0) {
      return res.status(401).json({ error: 'Tài khoản không còn tồn tại.' });
    }
    return res.status(200).json({ user: result.rows[0] });
  } catch (err) {
    logEvent('error', { event: 'auth_me_failed', code: err.code || null });
    return res.status(500).json({ error: 'Không thể xác thực phiên đăng nhập.' });
  }
});

// ==============================================================================
// 6. TASK CRUD ENDPOINTS (STRICTLY SCOPED TO AUTHENTICATED USER)
// ==============================================================================
app.get('/api/tasks', requireAuth, async (req, res) => {
  try {
    const { completed } = req.query;
    const params = [req.user.id];
    let sql = `
      SELECT id, title, description, to_char(due_date, 'YYYY-MM-DD') AS due_date,
             completed, created_at, updated_at
      FROM tasks
      WHERE user_id = $1
    `;

    if (completed !== undefined && completed !== '') {
      if (completed === 'true' || completed === 'false') {
        params.push(completed === 'true');
        sql += ` AND completed = $${params.length}`;
      } else {
        return res.status(400).json({ error: 'Tham số "completed" chỉ nhận true hoặc false.' });
      }
    }

    sql += ' ORDER BY id DESC';
    const result = await pool.query(sql, params);

    return res.status(200).json({
      tasks: result.rows.map(formatTask),
    });
  } catch (err) {
    logEvent('error', { event: 'tasks_list_failed', code: err.code || null });
    return res.status(500).json({ error: 'Không thể tải danh sách công việc.' });
  }
});

app.get('/api/tasks/:id', requireAuth, async (req, res) => {
  try {
    const taskId = parsePositiveId(req.params.id);
    if (!taskId) {
      return res.status(400).json({ error: 'Mã công việc không hợp lệ.' });
    }

    const result = await pool.query(
      `SELECT id, title, description, to_char(due_date, 'YYYY-MM-DD') AS due_date,
              completed, created_at, updated_at
       FROM tasks
       WHERE id = $1 AND user_id = $2`,
      [taskId, req.user.id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Không tìm thấy công việc.' });
    }

    return res.status(200).json({ task: formatTask(result.rows[0]) });
  } catch (err) {
    logEvent('error', { event: 'task_get_failed', code: err.code || null });
    return res.status(500).json({ error: 'Không thể tải công việc.' });
  }
});

app.post('/api/tasks', requireAuth, async (req, res) => {
  try {
    const rawTitle = req.body?.title;
    const rawDescription = req.body?.description;
    const rawDueDate = req.body?.due_date;

    if (typeof rawTitle !== 'string' || !rawTitle.trim()) {
      return res.status(400).json({ error: 'Tên công việc không được để trống.' });
    }
    const title = rawTitle.trim();
    if (title.length > 200) {
      return res.status(400).json({ error: 'Tên công việc tối đa 200 ký tự.' });
    }

    let description = '';
    if (rawDescription !== undefined && rawDescription !== null) {
      if (typeof rawDescription !== 'string') {
        return res.status(400).json({ error: 'Mô tả công việc phải là chuỗi văn bản.' });
      }
      if (rawDescription.length > 2000) {
        return res.status(400).json({ error: 'Mô tả công việc tối đa 2000 ký tự.' });
      }
      description = rawDescription.trim();
    }

    let dueDate = null;
    if (rawDueDate !== undefined && rawDueDate !== null && rawDueDate !== '') {
      if (!isValidCalendarDate(rawDueDate)) {
        return res.status(400).json({ error: 'Thời hạn phải đúng định dạng YYYY-MM-DD.' });
      }
      dueDate = rawDueDate;
    }

    const result = await pool.query(
      `INSERT INTO tasks (user_id, title, description, due_date)
       VALUES ($1, $2, $3, $4)
       RETURNING id, title, description, to_char(due_date, 'YYYY-MM-DD') AS due_date,
                 completed, created_at, updated_at`,
      [req.user.id, title, description, dueDate]
    );

    return res.status(201).json({ task: formatTask(result.rows[0]) });
  } catch (err) {
    if (err.code === '23514' || err.code === '22P02' || err.code === '22007') {
      return res.status(400).json({ error: 'Dữ liệu công việc không hợp lệ.' });
    }
    logEvent('error', { event: 'task_create_failed', code: err.code || null });
    return res.status(500).json({ error: 'Không thể tạo công việc.' });
  }
});

async function handleUpdateTask(req, res) {
  try {
    const taskId = parsePositiveId(req.params.id);
    if (!taskId) {
      return res.status(400).json({ error: 'Mã công việc không hợp lệ.' });
    }

    const updates = [];
    const params = [];

    if (req.body && Object.prototype.hasOwnProperty.call(req.body, 'title')) {
      const rawTitle = req.body.title;
      if (typeof rawTitle !== 'string' || !rawTitle.trim()) {
        return res.status(400).json({ error: 'Tên công việc không được để trống.' });
      }
      const title = rawTitle.trim();
      if (title.length > 200) {
        return res.status(400).json({ error: 'Tên công việc tối đa 200 ký tự.' });
      }
      params.push(title);
      updates.push(`title = $${params.length}`);
    }

    if (req.body && Object.prototype.hasOwnProperty.call(req.body, 'description')) {
      const rawDescription = req.body.description;
      if (rawDescription === null) {
        params.push('');
        updates.push(`description = $${params.length}`);
      } else if (typeof rawDescription === 'string' && rawDescription.length <= 2000) {
        params.push(rawDescription.trim());
        updates.push(`description = $${params.length}`);
      } else {
        return res.status(400).json({ error: 'Mô tả công việc không hợp lệ (tối đa 2000 ký tự).' });
      }
    }

    if (req.body && Object.prototype.hasOwnProperty.call(req.body, 'due_date')) {
      const rawDueDate = req.body.due_date;
      if (rawDueDate === null || rawDueDate === '') {
        updates.push('due_date = NULL');
      } else if (isValidCalendarDate(rawDueDate)) {
        params.push(rawDueDate);
        updates.push(`due_date = $${params.length}`);
      } else {
        return res.status(400).json({ error: 'Thời hạn phải đúng định dạng YYYY-MM-DD.' });
      }
    }

    if (req.body && Object.prototype.hasOwnProperty.call(req.body, 'completed')) {
      if (typeof req.body.completed !== 'boolean') {
        return res.status(400).json({ error: 'Trạng thái "completed" phải là kiểu boolean.' });
      }
      params.push(req.body.completed);
      updates.push(`completed = $${params.length}`);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'Không có trường dữ liệu nào cần cập nhật.' });
    }

    updates.push('updated_at = now()');
    params.push(taskId, req.user.id);

    const sql = `
      UPDATE tasks
      SET ${updates.join(', ')}
      WHERE id = $${params.length - 1} AND user_id = $${params.length}
      RETURNING id, title, description, to_char(due_date, 'YYYY-MM-DD') AS due_date,
                completed, created_at, updated_at
    `;

    const result = await pool.query(sql, params);
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Không tìm thấy công việc.' });
    }

    return res.status(200).json({ task: formatTask(result.rows[0]) });
  } catch (err) {
    if (err.code === '23514' || err.code === '22P02' || err.code === '22007') {
      return res.status(400).json({ error: 'Dữ liệu cập nhật không hợp lệ.' });
    }
    logEvent('error', { event: 'task_update_failed', code: err.code || null });
    return res.status(500).json({ error: 'Không thể cập nhật công việc.' });
  }
}

app.put('/api/tasks/:id', requireAuth, handleUpdateTask);
app.patch('/api/tasks/:id', requireAuth, handleUpdateTask);

app.delete('/api/tasks/:id', requireAuth, async (req, res) => {
  try {
    const taskId = parsePositiveId(req.params.id);
    if (!taskId) {
      return res.status(400).json({ error: 'Mã công việc không hợp lệ.' });
    }

    const result = await pool.query(
      'DELETE FROM tasks WHERE id = $1 AND user_id = $2 RETURNING id',
      [taskId, req.user.id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Không tìm thấy công việc.' });
    }

    return res.status(200).json({ deletedId: result.rows[0].id });
  } catch (err) {
    logEvent('error', { event: 'task_delete_failed', code: err.code || null });
    return res.status(500).json({ error: 'Không thể xóa công việc.' });
  }
});

// Handle malformed JSON request bodies without crashing
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Dữ liệu JSON không hợp lệ.' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Dữ liệu gửi lên quá lớn.' });
  }
  logEvent('error', { event: 'unhandled_middleware_error', message: err?.message || 'Unknown error' });
  return res.status(500).json({ error: 'Lỗi hệ thống.' });
});

// 404 handler
app.use((req, res) => {
  return res.status(404).json({ error: `Không tìm thấy đường dẫn ${req.method} ${req.path}` });
});

// ==============================================================================
// 7. STARTUP & GRACEFUL SHUTDOWN
// ==============================================================================
async function waitForDatabase(maxRetries = 10, delayMs = 3000) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      await pool.query('SELECT 1');
      logEvent('info', { event: 'db_connected', attempt });
      return;
    } catch (err) {
      logEvent('warn', {
        event: 'db_connect_retry',
        attempt,
        maxRetries,
        code: err.code || null,
      });
      if (attempt === maxRetries) {
        throw new Error('Could not establish PostgreSQL connection after maximum retries.');
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

async function startServer() {
  try {
    await waitForDatabase();

    const server = app.listen(PORT, '0.0.0.0', () => {
      logEvent('info', {
        event: 'server_started',
        port: PORT,
        sslEnabled: String(process.env.DB_SSL).toLowerCase() === 'true',
      });
    });

    const shutdown = (signal) => {
      logEvent('info', { event: 'server_shutting_down', signal });
      server.close(async () => {
        try {
          await pool.end();
          logEvent('info', { event: 'server_stopped' });
          process.exit(0);
        } catch (err) {
          logEvent('error', { event: 'db_pool_close_failed', code: err.code || null });
          process.exit(1);
        }
      });
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (err) {
    logEvent('error', { event: 'fatal_startup_error', message: err.message });
    process.exit(1);
  }
}

startServer();
