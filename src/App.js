import { useEffect, useMemo, useState } from 'react';
import './App.css';

const TOKEN_KEY = 'memo_auth_token';

function validateSignupInput(email, password) {
  if (!email.includes('@')) {
    return '올바른 이메일 형식이 아닙니다.';
  }
  if (password.length < 8) {
    return '비밀번호는 8자 이상이어야 합니다.';
  }
  if (!/[A-Z]/.test(password)) {
    return '비밀번호에 영문 대문자를 1자 이상 포함하세요.';
  }
  if (!/[a-z]/.test(password)) {
    return '비밀번호에 영문 소문자를 1자 이상 포함하세요.';
  }
  if (!/[0-9]/.test(password)) {
    return '비밀번호에 숫자를 1자 이상 포함하세요.';
  }
  if (!/[!@#$%^&*(),.?":{}|<>_\-+=~`[\]\\;/]/.test(password)) {
    return '비밀번호에 특수문자를 1자 이상 포함하세요.';
  }
  return '';
}

async function apiRequest(path, options = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  let response;
  try {
    response = await fetch(path, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
  } catch (_error) {
    clearTimeout(timeoutId);
    throw new Error(
      '서버에 연결할 수 없습니다. 백엔드 서버 실행 상태를 확인해 주세요.'
    );
  }
  clearTimeout(timeoutId);

  const responseText = await response.text();
  let data = {};
  if (responseText) {
    try {
      data = JSON.parse(responseText);
    } catch (_error) {
      data = {};
    }
  }

  if (!response.ok) {
    if (data.message) {
      throw new Error(data.message);
    }

    if (response.status >= 500) {
      throw new Error('서버 내부 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
    }

    if (response.status === 404) {
      throw new Error('요청한 API를 찾을 수 없습니다. 서버 경로를 확인해 주세요.');
    }

    throw new Error('요청 처리에 실패했습니다. 입력값을 다시 확인해 주세요.');
  }
  return data;
}

function App() {
  const [notes, setNotes] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [searchText, setSearchText] = useState('');
  const [newNoteText, setNewNoteText] = useState('');

  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ email: '', password: '' });
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '');
  const [currentUser, setCurrentUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(() => Boolean(localStorage.getItem(TOKEN_KEY)));
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [memoLoading, setMemoLoading] = useState(false);
  const [memoError, setMemoError] = useState('');

  const isLoggedIn = Boolean(token && currentUser);

  const formatDateTime = (isoString) => {
    if (!isoString) return '-';
    return new Date(isoString).toLocaleString('ko-KR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  useEffect(() => {
    if (!token) {
      setCurrentUser(null);
      setAuthChecking(false);
      return;
    }

    let canceled = false;
    const fetchMe = async () => {
      try {
        const result = await apiRequest('/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!canceled) {
          setCurrentUser(result.user);
          setAuthChecking(false);
        }
      } catch (_error) {
        if (!canceled) {
          localStorage.removeItem(TOKEN_KEY);
          setToken('');
          setCurrentUser(null);
          setAuthChecking(false);
        }
      }
    };

    fetchMe();
    return () => {
      canceled = true;
    };
  }, [token]);

  useEffect(() => {
    if (!token || !currentUser) return;

    let canceled = false;
    const fetchMemos = async () => {
      setMemoLoading(true);
      setMemoError('');
      try {
        const result = await apiRequest('/memos', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!canceled) {
          setNotes(result.memos.map((memo) => ({ ...memo, isEditing: false })));
        }
      } catch (error) {
        if (!canceled) {
          setMemoError(error.message);
        }
      } finally {
        if (!canceled) {
          setMemoLoading(false);
        }
      }
    };

    fetchMemos();
    return () => {
      canceled = true;
    };
  }, [token, currentUser]);

  const handleAuthInput = (key, value) => {
    setAuthForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');

    const email = authForm.email.trim();
    const password = authForm.password;

    if (!email || !password) {
      setAuthError('이메일과 비밀번호를 모두 입력하세요.');
      return;
    }

    if (authMode === 'signup') {
      const signupError = validateSignupInput(email, password);
      if (signupError) {
        setAuthError(signupError);
        return;
      }
    }

    setAuthLoading(true);
    try {
      const endpoint = authMode === 'signup' ? '/auth/signup' : '/auth/login';
      const result = await apiRequest(endpoint, {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });

      localStorage.setItem(TOKEN_KEY, result.token);
      setToken(result.token);
      setCurrentUser(result.user);
      setAuthChecking(false);
      setAuthForm({ email: '', password: '' });
    } catch (error) {
      setAuthError(error.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const logout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch (_error) {
      // no-op
    }

    localStorage.removeItem(TOKEN_KEY);
    setToken('');
    setCurrentUser(null);
    setAuthChecking(false);
    setNotes([]);
    setDrafts({});
    setSearchText('');
    setNewNoteText('');
    setMemoError('');
  };

  const createNewNote = async () => {
    const content = newNoteText.trim();
    if (!content) return;

    try {
      setMemoError('');
      const result = await apiRequest('/memos', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ content }),
      });

      setNotes((prev) => [{ ...result.memo, isEditing: false }, ...prev]);
      setNewNoteText('');
    } catch (error) {
      setMemoError(error.message);
    }
  };

  const startEditNote = (id) => {
    const target = notes.find((note) => note.id === id);
    if (!target) return;

    setNotes((prev) =>
      prev.map((note) =>
        note.id === id ? { ...note, isEditing: true } : note
      )
    );

    setDrafts((prev) => ({
      ...prev,
      [id]: {
        title: target.title,
        content: target.content,
      },
    }));
  };

  const updateDraft = (id, key, value) => {
    setDrafts((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        [key]: value,
      },
    }));
  };

  const saveNote = async (id) => {
    const draft = drafts[id];
    if (!draft) return;

    try {
      setMemoError('');
      const result = await apiRequest(`/memos/${id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: draft.title.trim(),
          content: draft.content.trim(),
        }),
      });

      setNotes((prev) =>
        prev.map((note) =>
          note.id === id
            ? {
                ...result.memo,
                isEditing: false,
              }
            : note
        )
      );

      setDrafts((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    } catch (error) {
      setMemoError(error.message);
    }
  };

  const deleteNote = async (id) => {
    try {
      setMemoError('');
      await apiRequest(`/memos/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });

      setNotes((prev) => prev.filter((note) => note.id !== id));
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    } catch (error) {
      setMemoError(error.message);
    }
  };

  const filteredNotes = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    if (!query) return notes;

    return notes.filter((note) => {
      const title = note.title.toLowerCase();
      const content = note.content.toLowerCase();
      return title.includes(query) || content.includes(query);
    });
  }, [notes, searchText]);

  if (authChecking) {
    return (
      <main className="min-h-screen bg-gradient-to-br from-slate-100 via-sky-50 to-emerald-50 px-4 py-16">
        <section className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600 shadow-sm">
          인증 상태 확인 중...
        </section>
      </main>
    );
  }

  if (!isLoggedIn) {
    return (
      <main className="min-h-screen bg-gradient-to-br from-slate-100 via-sky-50 to-emerald-50 px-4 py-16">
        <section className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
            Prisma Auth
          </p>
          <h1 className="mb-6 text-2xl font-bold text-slate-900">{authMode === 'signup' ? '회원가입' : '로그인'}</h1>

          <form className="space-y-3" onSubmit={handleAuthSubmit}>
            <div>
              <label htmlFor="email" className="mb-1 block text-sm font-semibold text-slate-700">
                이메일
              </label>
              <input
                id="email"
                type="email"
                className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-slate-800 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                value={authForm.email}
                onChange={(e) => handleAuthInput('email', e.target.value)}
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label htmlFor="password" className="mb-1 block text-sm font-semibold text-slate-700">
                비밀번호
              </label>
              <input
                id="password"
                type="password"
                className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-slate-800 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                value={authForm.password}
                onChange={(e) => handleAuthInput('password', e.target.value)}
                placeholder="6자 이상"
              />
            </div>

            {authError && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300"
            >
              {authLoading ? '처리 중...' : authMode === 'signup' ? '회원가입' : '로그인'}
            </button>
          </form>

          <button
            type="button"
            className="mt-4 w-full rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            onClick={() => {
              setAuthMode((prev) => (prev === 'signup' ? 'login' : 'signup'));
              setAuthError('');
            }}
          >
            {authMode === 'signup' ? '이미 계정이 있어요' : '계정이 없어요'}
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-100 via-emerald-50 to-orange-100 py-10 px-4">
      <section className="mx-auto w-full max-w-4xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Memo Studio</p>
            <h1 className="text-3xl font-bold text-slate-900 md:text-4xl">메모 앱</h1>
            <p className="mt-1 text-sm text-slate-600">{currentUser?.email}</p>
          </div>
          <button
            type="button"
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            onClick={logout}
          >
            로그아웃
          </button>
        </header>

        <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <label htmlFor="newMemo" className="mb-2 block text-sm font-semibold text-slate-700">
            새 메모를 작성하세요.
          </label>
          <textarea
            id="newMemo"
            className="mb-3 w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-800 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            value={newNoteText}
            onChange={(e) => setNewNoteText(e.target.value)}
            placeholder="해야 할 일, 아이디어, 생각을 기록해 보세요."
            rows={4}
          />
          <button
            type="button"
            className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
            onClick={createNewNote}
          >
            새 메모
          </button>
        </div>

        <div className="mb-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <label htmlFor="searchMemo" className="mb-2 block text-sm font-semibold text-slate-700">
            메모 검색
          </label>
          <input
            id="searchMemo"
            type="text"
            className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-slate-800 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="제목 또는 내용으로 검색"
          />
        </div>

        {memoLoading && (
          <div className="mb-4 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 shadow-sm">
            메모를 불러오는 중...
          </div>
        )}

        {memoError && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 shadow-sm">
            {memoError}
          </div>
        )}

        <ul className="grid gap-3">
          {filteredNotes.length === 0 ? (
            <li className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500 shadow-sm">
              검색 결과가 없습니다.
            </li>
          ) : (
            filteredNotes.map((note) => {
              const draft = drafts[note.id] || {
                title: note.title,
                content: note.content,
              };

              return (
                <li key={note.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  {note.isEditing ? (
                    <>
                      <input
                        type="text"
                        className="mb-2 w-full rounded-xl border border-slate-300 px-4 py-2.5 text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                        value={draft.title}
                        onChange={(e) => updateDraft(note.id, 'title', e.target.value)}
                        placeholder="제목"
                        autoFocus
                      />
                      <textarea
                        className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                        value={draft.content}
                        onChange={(e) => updateDraft(note.id, 'content', e.target.value)}
                        placeholder="메모 내용을 입력하세요"
                        rows={5}
                      />
                    </>
                  ) : (
                    <>
                      <h2 className="mb-2 text-xl font-bold text-slate-900">{note.title || '제목 없음'}</h2>
                      <p className="memo-content mb-0">{note.content || '내용 없음'}</p>
                      <div className="memo-meta mt-2 text-right">
                        <div>최초 작성: {formatDateTime(note.createdAt)}</div>
                        <div>최종 수정: {formatDateTime(note.updatedAt)}</div>
                      </div>
                    </>
                  )}

                  <div className="mt-3 flex gap-2">
                    {!note.isEditing && (
                      <button
                        type="button"
                        className="rounded-xl border border-emerald-600 px-4 py-2 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-50"
                        onClick={() => startEditNote(note.id)}
                      >
                        수정
                      </button>
                    )}

                    {note.isEditing && (
                      <button
                        type="button"
                        className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700"
                        onClick={() => saveNote(note.id)}
                      >
                        저장
                      </button>
                    )}

                    <button
                      type="button"
                      className="rounded-xl border border-rose-600 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-50"
                      onClick={() => deleteNote(note.id)}
                    >
                      삭제
                    </button>
                  </div>
                </li>
              );
            })
          )}
        </ul>
      </section>
    </main>
  );
}

export default App;
