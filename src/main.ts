import './style.css';
import {
  cellToString,
  formatOutput,
  parseInput,
  sortRows,
  type InputFormat,
  type OutputFormat,
  type Table,
} from './lib/convert';
import { ParseError } from './lib/errors';
import type { Cell } from './lib/flatten';
import { SAMPLE_CSV } from './sample';

const PREVIEW_ROWS = 500;
/** Characters of output shown in the textarea; copy/download always use everything. */
const OUTPUT_VIEW_LIMIT = 300_000;

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};

const el = {
  input: $<HTMLTextAreaElement>('input-text'),
  fileInput: $<HTMLInputElement>('file-input'),
  dropzone: $<HTMLDivElement>('dropzone'),
  inputPanel: $<HTMLElement>('input-panel'),
  sample: $<HTMLButtonElement>('sample-btn'),
  clear: $<HTMLButtonElement>('clear-btn'),
  inputFormat: $<HTMLSelectElement>('input-format'),
  inputDelimiter: $<HTMLSelectElement>('input-delimiter'),
  header: $<HTMLInputElement>('header-row'),
  infer: $<HTMLInputElement>('infer-types'),
  status: $<HTMLParagraphElement>('status'),
  error: $<HTMLDivElement>('error'),
  output: $<HTMLTextAreaElement>('output-text'),
  outputNote: $<HTMLParagraphElement>('output-note'),
  outputDelimiter: $<HTMLSelectElement>('output-delimiter'),
  outDelimiterWrap: $<HTMLLabelElement>('out-delimiter-wrap'),
  pretty: $<HTMLInputElement>('pretty'),
  prettyWrap: $<HTMLLabelElement>('pretty-wrap'),
  copy: $<HTMLButtonElement>('copy-btn'),
  download: $<HTMLButtonElement>('download-btn'),
  table: $<HTMLTableElement>('preview-table'),
  emptyPreview: $<HTMLParagraphElement>('empty-preview'),
  rowCount: $<HTMLParagraphElement>('row-count'),
  previewNote: $<HTMLParagraphElement>('preview-note'),
};

interface State {
  table: Table | null;
  sort: { column: number; direction: 'asc' | 'desc' } | null;
  sortedRows: Cell[][] | null;
  output: string;
  fileName: string;
}

const state: State = { table: null, sort: null, sortedRows: null, output: '', fileName: 'data' };

const DELIMITER_NAMES: Record<string, string> = { ',': 'comma', ';': 'semicolon', '\t': 'tab', '|': 'pipe' };
const FORMAT_NAMES: Record<InputFormat, string> = { csv: 'CSV', json: 'JSON', jsonl: 'JSON Lines' };
const EXTENSIONS: Record<OutputFormat, string> = { csv: 'csv', json: 'json', jsonl: 'jsonl', markdown: 'md' };
const MIME: Record<OutputFormat, string> = {
  csv: 'text/csv',
  json: 'application/json',
  jsonl: 'application/x-ndjson',
  markdown: 'text/markdown',
};

const nf = new Intl.NumberFormat();

function outputFormat(): OutputFormat {
  const checked = document.querySelector<HTMLInputElement>('input[name="out-format"]:checked');
  return (checked?.value ?? 'json') as OutputFormat;
}

function showError(message: string | null): void {
  el.error.hidden = message === null;
  el.error.textContent = message ?? '';
}

/** Re-parse the input text. Called on input changes and input option changes. */
function processInput(): void {
  const text = el.input.value;
  state.sort = null;
  state.sortedRows = null;

  if (text.trim() === '') {
    state.table = null;
    showError(null);
    el.status.textContent = '';
    render();
    return;
  }

  try {
    const result = parseInput(text, {
      format: el.inputFormat.value as InputFormat | 'auto',
      delimiter: el.inputDelimiter.value,
      header: el.header.checked,
      inferTypes: el.infer.checked,
    });
    state.table = result.table;
    showError(null);
    const parts = [`Read as ${FORMAT_NAMES[result.format]}`];
    if (result.delimiter) parts.push(`${DELIMITER_NAMES[result.delimiter] ?? JSON.stringify(result.delimiter)}-separated`);
    parts.push(`${nf.format(result.table.rows.length)} rows × ${nf.format(result.table.headers.length)} columns`);
    el.status.textContent = parts.join(' · ');
  } catch (err) {
    state.table = null;
    el.status.textContent = '';
    if (err instanceof ParseError) showError(err.message);
    else showError(err instanceof Error ? err.message : String(err));
  }
  render();
}

function currentRows(): Cell[][] {
  if (!state.table) return [];
  return state.sortedRows ?? state.table.rows;
}

/** Regenerate the output text and the preview from the parsed table. */
function render(): void {
  renderOutput();
  renderPreview();
}

function renderOutput(): void {
  const format = outputFormat();
  el.outDelimiterWrap.hidden = format !== 'csv';
  el.prettyWrap.hidden = format !== 'json';

  if (!state.table) {
    state.output = '';
    el.output.value = '';
    el.outputNote.hidden = true;
    el.copy.disabled = el.download.disabled = true;
    return;
  }

  const table: Table = { headers: state.table.headers, rows: currentRows() };
  state.output = formatOutput(table, format, {
    delimiter: el.outputDelimiter.value,
    header: el.header.checked,
    pretty: el.pretty.checked,
  });

  if (state.output.length > OUTPUT_VIEW_LIMIT) {
    el.output.value = state.output.slice(0, OUTPUT_VIEW_LIMIT);
    el.outputNote.hidden = false;
    el.outputNote.textContent = `Showing the first ${nf.format(OUTPUT_VIEW_LIMIT)} of ${nf.format(state.output.length)} characters. Copy and Download include everything.`;
  } else {
    el.output.value = state.output;
    el.outputNote.hidden = true;
  }
  el.copy.disabled = el.download.disabled = false;
}

function renderPreview(): void {
  const thead = el.table.tHead!;
  const tbody = el.table.tBodies[0]!;
  thead.replaceChildren();
  tbody.replaceChildren();

  if (!state.table) {
    el.emptyPreview.hidden = false;
    el.table.hidden = true;
    el.rowCount.textContent = '';
    el.previewNote.hidden = true;
    return;
  }

  const { headers } = state.table;
  const rows = currentRows();
  el.emptyPreview.hidden = headers.length > 0;
  el.table.hidden = headers.length === 0;

  const headRow = document.createElement('tr');
  headers.forEach((name, i) => {
    const th = document.createElement('th');
    th.scope = 'col';
    const active = state.sort?.column === i ? state.sort.direction : null;
    th.setAttribute('aria-sort', active === 'asc' ? 'ascending' : active === 'desc' ? 'descending' : 'none');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sort-btn';
    btn.dataset.column = String(i);
    const label = document.createElement('span');
    label.textContent = name;
    const icon = document.createElement('span');
    icon.className = 'sort-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = active === 'asc' ? '▲' : active === 'desc' ? '▼' : '↕';
    btn.append(label, icon);
    btn.title = `Sort by ${name}`;
    th.append(btn);
    headRow.append(th);
  });
  thead.append(headRow);

  const frag = document.createDocumentFragment();
  const shown = Math.min(rows.length, PREVIEW_ROWS);
  for (let r = 0; r < shown; r++) {
    const row = rows[r]!;
    const tr = document.createElement('tr');
    for (let c = 0; c < headers.length; c++) {
      const cell = row[c] ?? null;
      const td = document.createElement('td');
      if (cell === null) {
        td.className = 'null';
      } else {
        const text = cellToString(cell);
        td.textContent = text;
        if (typeof cell === 'number') td.className = 'num';
        else if (typeof cell === 'boolean') td.className = 'bool';
        if (text.length > 40) td.title = text;
      }
      tr.append(td);
    }
    frag.append(tr);
  }
  tbody.append(frag);

  const total = rows.length;
  el.rowCount.textContent = `${nf.format(total)} ${total === 1 ? 'row' : 'rows'}`;
  if (total > PREVIEW_ROWS) {
    el.previewNote.hidden = false;
    el.previewNote.textContent = `Previewing the first ${nf.format(PREVIEW_ROWS)} of ${nf.format(total)} rows. Sorting and conversion use all rows.`;
  } else {
    el.previewNote.hidden = true;
  }
}

function toggleSort(column: number): void {
  if (!state.table) return;
  const prev = state.sort;
  if (!prev || prev.column !== column) state.sort = { column, direction: 'asc' };
  else if (prev.direction === 'asc') state.sort = { column, direction: 'desc' };
  else state.sort = null;
  state.sortedRows = state.sort ? sortRows(state.table.rows, state.sort.column, state.sort.direction) : null;
  render();
  // Keep keyboard focus on the header that was activated.
  el.table.querySelector<HTMLButtonElement>(`.sort-btn[data-column="${column}"]`)?.focus();
}

async function loadFile(file: File): Promise<void> {
  const text = await file.text();
  state.fileName = file.name.replace(/\.[^.]+$/, '') || 'data';
  el.input.value = text;
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext === 'tsv') el.inputDelimiter.value = '\t';
  processInput();
}

let debounce: number | undefined;
el.input.addEventListener('input', () => {
  window.clearTimeout(debounce);
  debounce = window.setTimeout(processInput, 200);
});

for (const control of [el.inputFormat, el.inputDelimiter, el.header, el.infer]) {
  control.addEventListener('change', processInput);
}
for (const control of [el.outputDelimiter, el.pretty]) control.addEventListener('change', renderOutput);
document.querySelectorAll<HTMLInputElement>('input[name="out-format"]').forEach((r) => r.addEventListener('change', renderOutput));

el.table.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.sort-btn');
  if (btn) toggleSort(Number(btn.dataset.column));
});

el.sample.addEventListener('click', () => {
  el.input.value = SAMPLE_CSV;
  state.fileName = 'sample';
  el.inputFormat.value = 'auto';
  el.inputDelimiter.value = 'auto';
  processInput();
});

el.clear.addEventListener('click', () => {
  el.input.value = '';
  el.fileInput.value = '';
  state.fileName = 'data';
  processInput();
  el.input.focus();
});

el.fileInput.addEventListener('change', () => {
  const file = el.fileInput.files?.[0];
  if (file) void loadFile(file);
});

// Drag and drop anywhere on the input panel.
let dragDepth = 0;
el.inputPanel.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragDepth++;
  el.dropzone.classList.add('dragging');
});
el.inputPanel.addEventListener('dragover', (e) => e.preventDefault());
el.inputPanel.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) el.dropzone.classList.remove('dragging');
});
el.inputPanel.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  el.dropzone.classList.remove('dragging');
  const file = e.dataTransfer?.files[0];
  if (file) void loadFile(file);
});

el.copy.addEventListener('click', async () => {
  const original = 'Copy';
  try {
    await navigator.clipboard.writeText(state.output);
    el.copy.textContent = 'Copied!';
  } catch {
    // Fallback for browsers without async clipboard permission.
    el.output.value = state.output;
    el.output.select();
    el.copy.textContent = document.execCommand('copy') ? 'Copied!' : 'Copy failed';
    renderOutput();
  }
  window.setTimeout(() => (el.copy.textContent = original), 1500);
});

el.download.addEventListener('click', () => {
  const format = outputFormat();
  const ext = format === 'csv' && el.outputDelimiter.value === '\t' ? 'tsv' : EXTENSIONS[format];
  const blob = new Blob([state.output], { type: `${MIME[format]};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${state.fileName}.${ext}`;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
});

render();
