import type { Category, WordObj } from './types';

// The word list lives in this Google Sheet (tab "Words"):
// https://docs.google.com/spreadsheets/d/1xI_Icc-Jorofi7XLvf2EzuHbwjfE0p8i_I3ufZxqZxw/edit
// Columns: category_id | category | word | hint_1 | hint_2 | hint_3
// The sheet must be shared as "Anyone with the link: Viewer" for the app to read it.
// Edit the sheet and players get the new words the next time they open the app.
export const WORDS_SHEET_ID = '1xI_Icc-Jorofi7XLvf2EzuHbwjfE0p8i_I3ufZxqZxw';
export const WORDS_SHEET_TAB = 'Words';

const SHEET_CSV_URL =
  `https://docs.google.com/spreadsheets/d/${WORDS_SHEET_ID}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(WORDS_SHEET_TAB)}`;

// RFC 4180 CSV parser: handles quoted fields, "" escapes, commas and newlines inside quotes.
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

// Turns sheet rows into categories, in the order they first appear in the sheet.
export function rowsToCategories(rows: string[][]): Category[] {
  const header = rows[0]?.map(h => h.trim().toLowerCase()) ?? [];
  const col = (name: string) => header.indexOf(name);
  const iId = col('category_id'), iName = col('category'), iWord = col('word');
  const hintCols = ['hint_1', 'hint_2', 'hint_3'].map(col).filter(i => i >= 0);
  if (iId < 0 || iName < 0 || iWord < 0) throw new Error('Sheet is missing category_id, category or word column');

  const byId = new Map<string, Category>();
  for (const r of rows.slice(1)) {
    const id = r[iId]?.trim();
    const name = r[iName]?.trim();
    const text = r[iWord]?.trim();
    if (!id || !name || !text) continue; // skip blank or half-filled rows
    const hints = hintCols.map(i => r[i]?.trim()).filter((h): h is string => !!h);
    let cat = byId.get(id);
    if (!cat) { cat = { id, name, words: [] }; byId.set(id, cat); }
    const word: WordObj = { text, hints };
    cat.words.push(word);
  }
  return [...byId.values()];
}

export async function fetchSheetCategories(timeoutMs = 8000): Promise<Category[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(SHEET_CSV_URL, { signal: ctrl.signal, cache: 'no-store' });
    if (!res.ok) throw new Error(`Sheet request failed: ${res.status}`);
    const text = await res.text();
    if (text.trimStart().startsWith('<')) throw new Error('Sheet is not shared publicly');
    const categories = rowsToCategories(parseCsv(text));
    if (categories.length === 0) throw new Error('Sheet has no words');
    return categories;
  } finally {
    clearTimeout(timer);
  }
}
