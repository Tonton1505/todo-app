import React, { useState, useEffect, useCallback } from 'react';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
const TOKEN_KEY = 'todo_auth_token';

async function apiRequest(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Yêu cầu thất bại (HTTP ${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export default function App() {
  // Authentication state
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '');
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(Boolean(localStorage.getItem(TOKEN_KEY)));
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState('');

  // Task state
  const [tasks, setTasks] = useState([]);
  const [filter, setFilter] = useState('all'); // 'all' | 'pending' | 'completed'
  const [tasksLoading, setTasksLoading] = useState(false);
  const [taskError, setTaskError] = useState('');

  // Create form state
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newDueDate, setNewDueDate] = useState('');
  const [creating, setCreating] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editCompleted, setEditCompleted] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  const handleLogout = useCallback((message = '') => {
    localStorage.removeItem(TOKEN_KEY);
    setToken('');
    setUser(null);
    setTasks([]);
    setEditingId(null);
    setTaskError('');
    setAuthError(message);
  }, []);

  // Verify existing token on mount
  useEffect(() => {
    if (!token) {
      setAuthChecking(false);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const data = await apiRequest('/auth/me', { token });
        if (!cancelled) {
          setUser(data.user);
        }
      } catch (err) {
        if (!cancelled) {
          handleLogout(err.status === 401 ? 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.' : '');
        }
      } finally {
        if (!cancelled) {
          setAuthChecking(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [token, handleLogout]);

  // Load tasks when user or filter changes
  const fetchTasks = useCallback(async () => {
    if (!token || !user) return;
    setTasksLoading(true);
    setTaskError('');

    let query = '';
    if (filter === 'pending') query = '?completed=false';
    if (filter === 'completed') query = '?completed=true';

    try {
      const data = await apiRequest(`/tasks${query}`, { token });
      setTasks(data.tasks || []);
    } catch (err) {
      if (err.status === 401) {
        handleLogout('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.');
        return;
      }
      setTaskError(err.message);
    } finally {
      setTasksLoading(false);
    }
  }, [token, user, filter, handleLogout]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);

    try {
      const endpoint = authMode === 'register' ? '/auth/register' : '/auth/login';
      const data = await apiRequest(endpoint, {
        method: 'POST',
        body: {
          email: authEmail.trim(),
          password: authPassword,
        },
      });
      localStorage.setItem(TOKEN_KEY, data.token);
      setToken(data.token);
      setUser(data.user);
      setAuthPassword('');
      setAuthError('');
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleCreateTask = async (e) => {
    e.preventDefault();
    const trimmedTitle = newTitle.trim();
    if (!trimmedTitle) {
      setTaskError('Tên công việc không được để trống.');
      return;
    }

    setCreating(true);
    setTaskError('');
    try {
      await apiRequest('/tasks', {
        method: 'POST',
        token,
        body: {
          title: trimmedTitle,
          description: newDescription.trim(),
          due_date: newDueDate || null,
        },
      });
      setNewTitle('');
      setNewDescription('');
      setNewDueDate('');
      await fetchTasks();
    } catch (err) {
      if (err.status === 401) {
        handleLogout('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.');
        return;
      }
      setTaskError(err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleToggleCompleted = async (task) => {
    setTaskError('');
    try {
      await apiRequest(`/tasks/${task.id}`, {
        method: 'PATCH',
        token,
        body: { completed: !task.completed },
      });
      await fetchTasks();
    } catch (err) {
      if (err.status === 401) {
        handleLogout('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.');
        return;
      }
      setTaskError(err.message);
    }
  };

  const startEdit = (task) => {
    setEditingId(task.id);
    setEditTitle(task.title);
    setEditDescription(task.description || '');
    setEditDueDate(task.due_date || '');
    setEditCompleted(task.completed);
    setTaskError('');
  };

  const cancelEdit = () => {
    setEditingId(null);
    setTaskError('');
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    const trimmedTitle = editTitle.trim();
    if (!trimmedTitle) {
      setTaskError('Tên công việc không được để trống.');
      return;
    }

    setSavingEdit(true);
    setTaskError('');
    try {
      await apiRequest(`/tasks/${editingId}`, {
        method: 'PUT',
        token,
        body: {
          title: trimmedTitle,
          description: editDescription.trim(),
          due_date: editDueDate || null,
          completed: editCompleted,
        },
      });
      setEditingId(null);
      await fetchTasks();
    } catch (err) {
      if (err.status === 401) {
        handleLogout('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.');
        return;
      }
      setTaskError(err.message);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteTask = async (task) => {
    if (!window.confirm(`Bạn có chắc muốn xóa công việc "${task.title}"?`)) {
      return;
    }
    setTaskError('');
    try {
      await apiRequest(`/tasks/${task.id}`, {
        method: 'DELETE',
        token,
      });
      if (editingId === task.id) {
        setEditingId(null);
      }
      await fetchTasks();
    } catch (err) {
      if (err.status === 401) {
        handleLogout('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.');
        return;
      }
      setTaskError(err.message);
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 text-sm">
        Đang kiểm tra phiên đăng nhập...
      </div>
    );
  }

  // Authentication screen
  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-1">
            <h1 className="text-2xl font-bold text-slate-900">Quản lý công việc cá nhân</h1>
            <p className="text-sm text-slate-500">
              {authMode === 'login'
                ? 'Đăng nhập để xem và quản lý danh sách công việc của bạn.'
                : 'Tạo tài khoản mới để bắt đầu quản lý công việc.'}
            </p>
          </div>

          <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-xl text-sm font-medium">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError('');
              }}
              className={`py-2 rounded-lg transition ${
                authMode === 'login'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setAuthError('');
              }}
              className={`py-2 rounded-lg transition ${
                authMode === 'register'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Đăng ký
            </button>
          </div>

          {authError && (
            <div className="bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-xl px-4 py-3">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-sm font-medium text-slate-700">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="ban@example.com"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-sm font-medium text-slate-700">
                Mật khẩu
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={authMode === 'register' ? 8 : 1}
                autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder={authMode === 'register' ? 'Tối thiểu 8 ký tự' : 'Nhập mật khẩu'}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-semibold text-sm rounded-xl py-2.5 transition"
            >
              {authSubmitting
                ? 'Đang xử lý...'
                : authMode === 'register'
                ? 'Tạo tài khoản'
                : 'Đăng nhập'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Main task management screen
  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Header */}
        <header className="bg-white rounded-2xl border border-slate-200 shadow-sm px-6 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Quản lý công việc cá nhân</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Tài khoản: <span className="font-medium text-slate-700">{user.email}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleLogout('')}
            className="self-start sm:self-center text-sm font-medium px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 transition"
          >
            Đăng xuất
          </button>
        </header>

        {/* Error banner */}
        {taskError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-xl px-4 py-3 flex items-center justify-between gap-3">
            <span>{taskError}</span>
            <button
              type="button"
              onClick={() => setTaskError('')}
              className="text-rose-500 hover:text-rose-700 font-bold"
              aria-label="Đóng thông báo lỗi"
            >
              ×
            </button>
          </div>
        )}

        {/* Create task form */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Thêm công việc mới</h2>
          <form onSubmit={handleCreateTask} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="new-title" className="block text-xs font-medium text-slate-600">
                  Tên công việc *
                </label>
                <input
                  id="new-title"
                  type="text"
                  required
                  maxLength={200}
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Nhập tên công việc..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="new-due-date" className="block text-xs font-medium text-slate-600">
                  Thời hạn
                </label>
                <input
                  id="new-due-date"
                  type="date"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="new-desc" className="block text-xs font-medium text-slate-600">
                Mô tả
              </label>
              <textarea
                id="new-desc"
                rows={2}
                maxLength={2000}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Ghi chú chi tiết (không bắt buộc)..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-y"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creating}
                className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-semibold text-sm px-5 py-2 rounded-xl transition"
              >
                {creating ? 'Đang thêm...' : 'Thêm công việc'}
              </button>
            </div>
          </form>
        </section>

        {/* Filter & Task list */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">
              Danh sách công việc ({tasks.length})
            </h2>

            <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-medium">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`px-3 py-1.5 rounded-lg transition ${
                  filter === 'all'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tất cả
              </button>
              <button
                type="button"
                onClick={() => setFilter('pending')}
                className={`px-3 py-1.5 rounded-lg transition ${
                  filter === 'pending'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Chưa hoàn thành
              </button>
              <button
                type="button"
                onClick={() => setFilter('completed')}
                className={`px-3 py-1.5 rounded-lg transition ${
                  filter === 'completed'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Đã hoàn thành
              </button>
            </div>
          </div>

          {tasksLoading ? (
            <div className="py-10 text-center text-sm text-slate-500">Đang tải danh sách công việc...</div>
          ) : tasks.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50">
              {filter === 'pending'
                ? 'Không có công việc nào chưa hoàn thành.'
                : filter === 'completed'
                ? 'Chưa có công việc nào đã hoàn thành.'
                : 'Chưa có công việc nào. Hãy thêm công việc mới ở trên.'}
            </div>
          ) : (
            <ul className="space-y-3">
              {tasks.map((task) => {
                const isEditing = editingId === task.id;
                return (
                  <li
                    key={task.id}
                    className="rounded-xl border border-slate-200 p-4 bg-white hover:border-slate-300 transition"
                  >
                    {isEditing ? (
                      <form onSubmit={handleSaveEdit} className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="sm:col-span-2 space-y-1">
                            <label className="block text-xs font-medium text-slate-600">
                              Tên công việc *
                            </label>
                            <input
                              type="text"
                              required
                              maxLength={200}
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="block text-xs font-medium text-slate-600">
                              Thời hạn
                            </label>
                            <input
                              type="date"
                              value={editDueDate}
                              onChange={(e) => setEditDueDate(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-xs font-medium text-slate-600">
                            Mô tả
                          </label>
                          <textarea
                            rows={2}
                            maxLength={2000}
                            value={editDescription}
                            onChange={(e) => setEditDescription(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                          />
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editCompleted}
                              onChange={(e) => setEditCompleted(e.target.checked)}
                              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                            />
                            <span>{editCompleted ? 'Đã hoàn thành' : 'Chưa hoàn thành'}</span>
                          </label>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={cancelEdit}
                              className="text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100"
                            >
                              Hủy
                            </button>
                            <button
                              type="submit"
                              disabled={savingEdit}
                              className="text-xs font-semibold px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white"
                            >
                              {savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
                            </button>
                          </div>
                        </div>
                      </form>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={task.completed}
                            onChange={() => handleToggleCompleted(task)}
                            aria-label={`Đánh dấu trạng thái cho ${task.title}`}
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          />
                          <div className="flex-1 min-w-0 space-y-1">
                            <p
                              className={`text-sm font-medium break-words ${
                                task.completed ? 'line-through text-slate-400' : 'text-slate-900'
                              }`}
                            >
                              {task.title}
                            </p>
                            {task.description && (
                              <p className="text-xs text-slate-600 whitespace-pre-wrap break-words">
                                {task.description}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
                              <span
                                className={`px-2 py-0.5 rounded-full font-medium ${
                                  task.completed
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                                }`}
                              >
                                {task.completed ? 'Đã hoàn thành' : 'Chưa hoàn thành'}
                              </span>
                              {task.due_date && (
                                <span className="text-slate-500">Hạn: {task.due_date}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                          <button
                            type="button"
                            onClick={() => startEdit(task)}
                            className="text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 transition"
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTask(task)}
                            className="text-xs font-medium px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 transition"
                          >
                            Xóa
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
