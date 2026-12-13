/**
 * Tiruan layanan Google Apps Script (Spreadsheet, Drive, Properties, dst.) di memori.
 * Dipakai untuk menjalankan apps-script/Code.gs yang ASLI di komputer, tanpa akun Google.
 * Hanya untuk pengembangan dan pengujian. Data hilang saat proses dihentikan.
 */
const fs = require('fs');
const vm = require('vm');
const crypto = require('crypto');

function createGas(codePath, opts) {
  opts = opts || {};
  const props = { API_TOKEN: opts.token || 'dev-token-123' };
  const drive = new Map();            // id -> {id,name,blob,trashed}
  let idSeq = 1;
  const newId = (p) => p + (idSeq++).toString(36).padStart(6, '0');

  /* ---------- Spreadsheet ---------- */
  class Range {
    constructor(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
    setNumberFormat() { return this; }
    setFontWeight() { return this; }
    setBackground() { return this; }
    setValue(v) { this.sh._set(this.r, this.c, v); return this; }
    setValues(vals) {
      for (let i = 0; i < vals.length; i++) for (let j = 0; j < vals[i].length; j++) this.sh._set(this.r + i, this.c + j, vals[i][j]);
      return this;
    }
    getValues() {
      const out = [];
      for (let i = 0; i < this.nr; i++) { const row = []; for (let j = 0; j < this.nc; j++) row.push(this.sh._get(this.r + i, this.c + j)); out.push(row); }
      return out;
    }
  }
  class Sheet {
    constructor(name) { this.name = name; this.cells = new Map(); this.maxRows = 1000; }
    _set(r, c, v) { this.cells.set(r + ',' + c, v === null || v === undefined ? '' : String(v)); }
    _get(r, c) { return this.cells.get(r + ',' + c) || ''; }
    getRange(r, c, nr, nc) { return new Range(this, r, c, nr || 1, nc || 1); }
    getLastRow() { let m = 0; this.cells.forEach((v, k) => { if (v !== '') m = Math.max(m, +k.split(',')[0]); }); return m; }
    getMaxRows() { return this.maxRows; }
    insertRowsAfter(_, n) { this.maxRows += n; }
    setFrozenRows() { }
    deleteRow(row) {
      const next = new Map();
      this.cells.forEach((v, k) => {
        const [r, c] = k.split(',').map(Number);
        if (r < row) next.set(k, v); else if (r > row) next.set((r - 1) + ',' + c, v);
      });
      this.cells = next;
    }
  }
  class Spreadsheet {
    constructor(name) { this.name = name; this.id = newId('ss'); this.sheets = [new Sheet('Sheet1')]; }
    getId() { return this.id; }
    getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }
    insertSheet(n) { const s = new Sheet(n); this.sheets.push(s); return s; }
    getSheets() { return this.sheets; }
    deleteSheet(s) { this.sheets = this.sheets.filter((x) => x !== s); }
  }
  const books = new Map();
  const SpreadsheetApp = {
    getActiveSpreadsheet() { return null; },
    create(name) { const b = new Spreadsheet(name); books.set(b.id, b); return b; },
    openById(id) { if (!books.has(id)) throw new Error('Spreadsheet tidak ditemukan'); return books.get(id); }
  };

  /* ---------- Utilities ---------- */
  const mkBlob = (bytes, mime, name) => ({
    _b: Buffer.from(bytes), getBytes() { return this._b; }, getContentType() { return mime; }, getName() { return name; }
  });
  const p2 = (n) => String(n).padStart(2, '0');
  const Utilities = {
    getUuid: () => crypto.randomUUID(),
    formatDate(d, tz, fmt) {
      return fmt.replace('yyyy', d.getFullYear()).replace('MM', p2(d.getMonth() + 1)).replace('dd', p2(d.getDate()))
        .replace('HH', p2(d.getHours())).replace('mm', p2(d.getMinutes())).replace('ss', p2(d.getSeconds()));
    },
    formatString(f, n) { return f.replace('%03d', String(n).padStart(3, '0')); },
    newBlob: (bytes, mime, name) => mkBlob(bytes, mime, name),
    base64Decode: (s) => Buffer.from(s, 'base64'),
    base64Encode: (b) => Buffer.from(b).toString('base64'),
    sleep() { }
  };

  /* ---------- Drive ---------- */
  const fileObj = (rec) => ({
    getId: () => rec.id,
    getBlob: () => rec.blob,
    getThumbnail: () => { throw new Error('tidak ada thumbnail'); },
    setTrashed: (t) => { rec.trashed = t; }
  });
  const folders = new Map();
  const DriveApp = {
    createFolder(name) {
      const f = { id: newId('fo'), name, trashed: false };
      folders.set(f.id, f);
      return { getId: () => f.id, isTrashed: () => f.trashed, createFile(blob) { const r = { id: newId('fi'), blob, trashed: false }; drive.set(r.id, r); return fileObj(r); } };
    },
    getFolderById(id) {
      const f = folders.get(id); if (!f) throw new Error('Folder tidak ada');
      return { getId: () => f.id, isTrashed: () => f.trashed, createFile(blob) { const r = { id: newId('fi'), blob, trashed: false }; drive.set(r.id, r); return fileObj(r); } };
    },
    getFileById(id) { const r = drive.get(id); if (!r) throw new Error('File tidak ada'); return fileObj(r); }
  };

  /* ---------- Lain-lain ---------- */
  const PropertiesService = {
    getScriptProperties: () => ({
      getProperty: (k) => (k in props ? props[k] : null),
      setProperty: (k, v) => { props[k] = String(v); },
      deleteProperty: (k) => { delete props[k]; }
    })
  };
  const LockService = { getScriptLock: () => ({ waitLock() { }, releaseLock() { } }) };
  const ContentService = {
    MimeType: { JSON: 'application/json' },
    createTextOutput: (s) => ({ _s: s, setMimeType() { return this; }, getContent() { return this._s; } })
  };
  const Session = { getScriptTimeZone: () => 'Asia/Jakarta' };
  const logs = [];
  const Logger = { log: (m) => logs.push(String(m)) };

  const ctx = vm.createContext({
    SpreadsheetApp, Utilities, DriveApp, PropertiesService, LockService, ContentService, Session, Logger, console
  });
  vm.runInContext(fs.readFileSync(codePath, 'utf8'), ctx, { filename: 'Code.gs' });

  /** Panggil API persis seperti permintaan HTTP: kembalikan objek balasan JSON */
  function request(bodyText) {
    const out = ctx.doPost({ postData: { contents: bodyText } });
    return JSON.parse(out.getContent());
  }
  function call(fn, args, token) {
    return request(JSON.stringify({ fn, args: args || [], token: token === undefined ? props.API_TOKEN : token }));
  }
  return { ctx, props, logs, request, call, drive, books };
}

module.exports = { createGas };
