// Web app URL of the Apps Script backend (apps-script/Code.gs), ending in /exec.
// Set it here after deploying, or at build time with VITE_ADMIN_API_URL.
export const ADMIN_API_URL: string =
  import.meta.env.VITE_ADMIN_API_URL ||
  'https://script.google.com/macros/s/AKfycbx6NWOOPMgeDZCll2Uu4FB0Eyhftgr2mxKcfICFCCmcmDcq0LfJO9OJPA3hwPQRJzokpg/exec';

export const HINT_COUNT = 3;

export interface SheetRow {
  row: number;
  category_id: string;
  category: string;
  word: string;
  hints: string[];
}

export interface RowData {
  category_id: string;
  category: string;
  word: string;
  hint_1: string;
  hint_2: string;
  hint_3: string;
}

export class ApiError extends Error {
  expired: boolean;
  constructor(message: string, expired = false) {
    super(message);
    this.expired = expired;
  }
}

// text/plain keeps this a "simple" request, so the browser skips the CORS
// preflight that Apps Script can't answer.
async function call<T>(payload: Record<string, unknown>): Promise<T> {
  if (!ADMIN_API_URL) throw new ApiError('The editor backend URL is not set yet (see src/admin/api.ts).');
  let res: Response;
  try {
    res = await fetch(ADMIN_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new ApiError('Could not reach the server. Check your connection.');
  }
  const data = await res.json().catch(() => null);
  if (!data) throw new ApiError('The server sent an unexpected response.');
  if (!data.ok) throw new ApiError(data.error || 'Something went wrong.', !!data.expired);
  return data as T;
}

export const api = {
  login: (username: string, password: string) =>
    call<{ token: string; username: string }>({ action: 'login', username, password }),
  logout: (token: string) => call<object>({ action: 'logout', token }),
  list: (token: string) => call<{ rows: SheetRow[] }>({ action: 'list', token }),
  add: (token: string, data: RowData) => call<{ row: number }>({ action: 'add', token, data }),
  save: (token: string, row: number, expectedWord: string, data: RowData) =>
    call<object>({ action: 'save', token, row, expectedWord, data }),
  remove: (token: string, row: number, expectedWord: string) =>
    call<object>({ action: 'delete', token, row, expectedWord }),
};

export function toRowData(categoryId: string, category: string, word: string, hints: string[]): RowData {
  return {
    category_id: categoryId,
    category,
    word,
    hint_1: hints[0] ?? '',
    hint_2: hints[1] ?? '',
    hint_3: hints[2] ?? '',
  };
}

// A hint must never give the answer away: flag hints that contain the word
// or any of its longer parts.
export function leakingHint(word: string, hint: string): boolean {
  const w = word.trim().toLowerCase();
  const h = hint.trim().toLowerCase();
  if (!w || !h) return false;
  if (h.includes(w)) return true;
  return w
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(p => p.length > 3)
    .some(p => new RegExp(`\\b${p}\\b`).test(h));
}
