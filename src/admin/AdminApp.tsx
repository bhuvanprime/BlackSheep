import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LogOut, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { api, ApiError, HINT_COUNT, leakingHint, toRowData, type SheetRow } from './api';
import styles from './Admin.module.css';

const TOKEN_KEY = 'bs-admin-token';
const USER_KEY = 'bs-admin-user';
const NEW_CATEGORY = '__new__';

type Toast = { id: number; text: string; kind: 'ok' | 'error' };

export function AdminApp() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || '');
  const [username, setUsername] = useState(() => sessionStorage.getItem(USER_KEY) || '');
  const [toast, setToast] = useState<Toast | null>(null);
  const [toastOpen, setToastOpen] = useState(false);
  const toastTimer = useRef<number | undefined>(undefined);

  const notify = useCallback((text: string, kind: Toast['kind'] = 'ok') => {
    window.clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), text, kind });
    setToastOpen(true);
    toastTimer.current = window.setTimeout(() => setToastOpen(false), 2600);
  }, []);

  const signOut = useCallback((message?: string) => {
    if (token) api.logout(token).catch(() => {});
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    setToken('');
    if (message) notify(message, 'error');
  }, [token, notify]);

  return (
    <div className={styles.page}>
      {token ? (
        <Editor token={token} username={username} notify={notify} onSignOut={signOut} />
      ) : (
        <Login
          onLogin={(t, u) => {
            sessionStorage.setItem(TOKEN_KEY, t);
            sessionStorage.setItem(USER_KEY, u);
            setToken(t);
            setUsername(u);
          }}
        />
      )}
      <div
        className={styles.toast}
        data-open={toastOpen}
        data-kind={toast?.kind}
        role="status"
        aria-live="polite"
      >
        {toast?.text}
      </div>
    </div>
  );
}

function Login({ onLogin }: { onLogin: (token: string, username: string) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api.login(username, password);
      onLogin(res.token, res.username);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={styles.loginCard} onSubmit={submit}>
      <img src={`${import.meta.env.BASE_URL}logo.png`} alt="" className={styles.logo} />
      <h1 className={styles.title}>Word editor</h1>
      <p className={styles.muted}>Sign in to edit words and hints.</p>
      <label className={styles.field}>
        <span>Username</span>
        <input value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" autoFocus required />
      </label>
      <label className={styles.field}>
        <span>Password</span>
        <input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required />
      </label>
      {error && <p className={styles.error}>{error}</p>}
      <button className={styles.primary} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  );
}

interface EditorProps {
  token: string;
  username: string;
  notify: (text: string, kind?: 'ok' | 'error') => void;
  onSignOut: (message?: string) => void;
}

function Editor({ token, username, notify, onSignOut }: EditorProps) {
  const [rows, setRows] = useState<SheetRow[] | null>(null);
  const [pickedCategoryId, setCategoryId] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);

  const handleError = useCallback((err: unknown) => {
    if (err instanceof ApiError && err.expired) onSignOut(err.message);
    else notify(err instanceof Error ? err.message : 'Something went wrong.', 'error');
  }, [notify, onSignOut]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.list(token);
      setRows(res.rows);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  }, [token, handleError]);

  useEffect(() => { load(); }, [load]);

  const categories = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number }>();
    for (const r of rows ?? []) {
      const c = map.get(r.category_id) ?? { id: r.category_id, name: r.category, count: 0 };
      c.count++;
      map.set(r.category_id, c);
    }
    return [...map.values()];
  }, [rows]);

  // Fall back to the first category until one is picked, or if the picked one vanished.
  const categoryId = categories.some(c => c.id === pickedCategoryId)
    ? pickedCategoryId
    : categories[0]?.id ?? '';

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (rows ?? []).filter(r =>
      q
        ? [r.word, r.category, ...r.hints].some(v => v.toLowerCase().includes(q))
        : r.category_id === categoryId
    );
  }, [rows, categoryId, query]);

  const current = categories.find(c => c.id === categoryId);

  return (
    <div className={styles.editor}>
      <header className={styles.topBar}>
        <div>
          <h1 className={styles.title}>Word editor</h1>
          <p className={styles.muted}>Signed in as {username}. Changes go live in the game right away.</p>
        </div>
        <div className={styles.topActions}>
          <button className={styles.iconBtn} onClick={load} disabled={loading} aria-label="Reload">
            <RefreshCw size={18} />
          </button>
          <button className={styles.iconBtn} onClick={() => onSignOut()} aria-label="Sign out">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <div className={styles.filters}>
        <select value={categoryId} onChange={e => { setCategoryId(e.target.value); setQuery(''); }}>
          {categories.map(c => (
            <option key={c.id} value={c.id}>{c.name} ({c.count})</option>
          ))}
        </select>
        <label className={styles.search}>
          <Search size={16} />
          <input placeholder="Search all words and hints" value={query} onChange={e => setQuery(e.target.value)} />
        </label>
      </div>

      {rows === null ? (
        <p className={styles.muted}>Loading words…</p>
      ) : (
        <>
          <AddWord
            categories={categories}
            defaultCategoryId={categoryId}
            onAdd={async (data) => {
              try {
                await api.add(token, data);
                notify(`Added “${data.word}”`);
                setCategoryId(data.category_id);
                setQuery('');
                await load();
                return true;
              } catch (err) {
                handleError(err);
                return false;
              }
            }}
          />

          <p className={styles.count}>
            {query
              ? `${visible.length} ${visible.length === 1 ? 'match' : 'matches'}`
              : `${visible.length} ${visible.length === 1 ? 'word' : 'words'} in ${current?.name ?? ''}`}
          </p>

          <div className={styles.list}>
            {visible.map(r => (
              <WordCard
                key={`${r.row}-${r.word}`}
                row={r}
                onSave={async (word, hints) => {
                  try {
                    await api.save(token, r.row, r.word, toRowData(r.category_id, r.category, word, hints));
                    setRows(prev => prev?.map(x => (x.row === r.row ? { ...x, word, hints } : x)) ?? prev);
                    notify(`Saved “${word}”`);
                    return true;
                  } catch (err) {
                    handleError(err);
                    return false;
                  }
                }}
                onDelete={async () => {
                  if (!window.confirm(`Delete “${r.word}”? This removes it from the game.`)) return;
                  try {
                    await api.remove(token, r.row, r.word);
                    notify(`Deleted “${r.word}”`);
                    await load(); // row numbers below it have shifted
                  } catch (err) {
                    handleError(err);
                  }
                }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function HintInputs({ word, hints, onChange }: { word: string; hints: string[]; onChange: (h: string[]) => void }) {
  return (
    <div className={styles.hints}>
      {Array.from({ length: HINT_COUNT }, (_, i) => {
        const value = hints[i] ?? '';
        const leak = leakingHint(word, value);
        return (
          <label key={i} className={styles.hintField}>
            <input
              placeholder={`Hint ${i + 1}${i === 0 ? '' : ' (optional)'}`}
              value={value}
              aria-invalid={leak}
              onChange={e => {
                const next = [...hints];
                next[i] = e.target.value;
                onChange(next);
              }}
            />
            {leak && <span className={styles.warn}>This hint gives away the word.</span>}
          </label>
        );
      })}
    </div>
  );
}

function WordCard({ row, onSave, onDelete }: {
  row: SheetRow;
  onSave: (word: string, hints: string[]) => Promise<boolean>;
  onDelete: () => void;
}) {
  const [word, setWord] = useState(row.word);
  const [hints, setHints] = useState(row.hints);
  const [busy, setBusy] = useState(false);

  const dirty = word.trim() !== row.word || hints.some((h, i) => h.trim() !== (row.hints[i] ?? ''));
  const hasLeak = hints.some(h => leakingHint(word, h));
  const canSave = dirty && !!word.trim() && !hasLeak && !busy;

  const save = async () => {
    setBusy(true);
    await onSave(word.trim(), hints.map(h => h.trim()));
    setBusy(false);
  };

  return (
    <div className={styles.card} data-dirty={dirty}>
      <div className={styles.cardHead}>
        <input className={styles.wordInput} value={word} onChange={e => setWord(e.target.value)} aria-label="Word" />
        <button className={styles.iconBtn} onClick={onDelete} aria-label={`Delete ${row.word}`}>
          <Trash2 size={16} />
        </button>
      </div>
      <HintInputs word={word} hints={hints} onChange={setHints} />
      {dirty && (
        <div className={styles.cardActions}>
          <button className={styles.ghost} onClick={() => { setWord(row.word); setHints(row.hints); }}>Undo</button>
          <button className={styles.primary} onClick={save} disabled={!canSave}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      )}
    </div>
  );
}

function slug(name: string) {
  return 'cat-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
}

function AddWord({ categories, defaultCategoryId, onAdd }: {
  categories: { id: string; name: string }[];
  defaultCategoryId: string;
  onAdd: (data: ReturnType<typeof toRowData>) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [categoryId, setCategoryId] = useState(defaultCategoryId);
  const [newCategory, setNewCategory] = useState('');
  const [word, setWord] = useState('');
  const [hints, setHints] = useState<string[]>(['', '', '']);
  const [busy, setBusy] = useState(false);

  const isNew = categoryId === NEW_CATEGORY;
  const hasLeak = hints.some(h => leakingHint(word, h));
  const canAdd = !!word.trim() && !!hints[0]?.trim() && !hasLeak && (!isNew || !!newCategory.trim()) && !busy;

  if (!open) {
    return (
      <button className={styles.addBtn} onClick={() => { setCategoryId(defaultCategoryId); setOpen(true); }}>
        <Plus size={18} /> Add a word
      </button>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = isNew ? newCategory.trim() : categories.find(c => c.id === categoryId)?.name ?? '';
    const id = isNew ? slug(name) : categoryId;
    setBusy(true);
    const ok = await onAdd(toRowData(id, name, word.trim(), hints.map(h => h.trim())));
    setBusy(false);
    if (ok) {
      setWord('');
      setHints(['', '', '']);
      setNewCategory('');
      setOpen(false);
    }
  };

  return (
    <form className={`${styles.card} ${styles.addCard}`} onSubmit={submit}>
      <select value={categoryId} onChange={e => setCategoryId(e.target.value)}>
        {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        <option value={NEW_CATEGORY}>+ New category…</option>
      </select>
      {isNew && (
        <input placeholder="New category name" value={newCategory} onChange={e => setNewCategory(e.target.value)} />
      )}
      <input className={styles.wordInput} placeholder="Word" value={word} onChange={e => setWord(e.target.value)} autoFocus />
      <HintInputs word={word} hints={hints} onChange={setHints} />
      <div className={styles.cardActions}>
        <button type="button" className={styles.ghost} onClick={() => setOpen(false)}>Cancel</button>
        <button className={styles.primary} disabled={!canAdd}>{busy ? 'Adding…' : 'Add word'}</button>
      </div>
    </form>
  );
}
