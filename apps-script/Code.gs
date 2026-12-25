/**
 * ============================================================
 *  SKP HARIAN - Google Apps Script Web App
 *  Database : Google Spreadsheet (dibuat otomatis saat pertama dijalankan)
 *  Dokumen  : Google Drive (folder dibuat otomatis)
 * ============================================================
 */

// Skema kolom tiap sheet
const SCHEMA = {
  Shift:            ['id', 'nama', 'jamMulai', 'jamSelesai'],
  RHK:              ['id', 'kode', 'nama', 'indikator', 'saran'],
  PeriodeSKP:       ['id', 'nama', 'mulai', 'selesai'],
  PeriodePelaporan: ['id', 'nama', 'mulai', 'selesai', 'periodeSkpId'],
  Harian:           ['tanggal', 'shiftId', 'catatan'],
  Kegiatan:         ['id', 'tanggal', 'jamMulai', 'jamSelesai', 'uraian', 'rhkId', 'createdAt'],
  Dokumentasi:      ['id', 'tanggal', 'fileId', 'nama', 'keterangan', 'createdAt', 'urutan'],
  Profil:           ['key', 'value'],
  Teks:             ['key', 'value']
};

const MASTER_TABLES = ['Shift', 'RHK', 'PeriodeSKP', 'PeriodePelaporan'];
const PROFIL_KEYS = ['nama', 'namaGelar', 'nip', 'pangkat', 'jabatan', 'sebutan', 'unit', 'kota'];

// Teks laporan yang bisa diatur dari menu Database > Teks Laporan.
// Variabel yang bisa dipakai di dalam teks: {jabatan} {sebutan} {unit} {nama}
const TEKS_KEYS = ['kopInstansi', 'kopAlamat', 'umum', 'maksud', 'dasar', 'penutup'];
const DEFAULT_TEKS = {
  kopInstansi: 'KEMENTERIAN SOSIAL REPUBLIK INDONESIA\n' +
    'PUSAT PENDIDIKAN, PELATIHAN, DAN PENGEMBANGAN PROFESI\n' +
    'KESEJAHTERAAN SOSIAL\n' +
    'SEKOLAH RAKYAT TERINTEGRASI 1 KABUPATEN JOMBANG',
  kopAlamat: 'Jl. Prof. Dr. Nurcholis Madjid, Desa Tunggorono Kec. Jombang, Kab. Jombang,\n' +
    'Prov Jawa Timur, Kode Pos 61419,  Email:sekolahrakyatjombang@gmail.com',
  umum: '{jabatan} berperan sebagai pengawas, pembimbing karakter, dan pendamping kehidupan sehari-hari siswa di {unit}. ' +
    'Pelaksanaan tugas dilaksanakan dalam sistem 3 shift (Pagi, Sore, dan Malam) untuk memastikan pengawasan berlangsung 24 jam penuh.',
  maksud: 'Melaksanakan tugas pokok dan fungsi {jabatan} secara profesional guna mendukung penyelenggaraan pendidikan asrama ' +
    'yang tertib, aman, dan bermakna bagi seluruh siswa.',
  dasar: 'Keputusan Kepala Pusat Pendidikan, Pelatihan, dan Pengembangan Profesi Nomor: 1111/1/HM.01.03/4/2026 tentang Penetapan ' +
    'Tenaga Kependidikan di Sekolah Rakyat Tahun Ajaran 2026/2027 sebagai {jabatan} pada {unit}.',
  penutup: 'Demikian laporan kegiatan harian ini disusun sebagai bentuk pertanggungjawaban pelaksanaan tugas {sebutan}.'
};

/* ------------------------------------------------------------
 *  API  (dipanggil dari situs statis, mis. GitHub Pages)
 *
 *  - Semua permintaan: POST berisi teks JSON  {"fn": "...", "args": [...], "token": "..."}
 *  - Balasan: {"ok": true, "data": ...}  atau  {"ok": false, "error": "...", "code": "AUTH"|"SETUP"}
 *  - Kode akses disimpan di  Project Settings > Script properties > API_TOKEN
 *    (jalankan fungsi buatKodeAkses() sekali untuk membuatnya otomatis)
 * ---------------------------------------------------------- */

// Hanya fungsi di daftar ini yang boleh dipanggil dari luar.
const API = {
  ping: function () { return true; },
  getMasters: getMasters, saveMaster: saveMaster, deleteMaster: deleteMaster,
  saveProfil: saveProfil, saveTeks: saveTeks,
  getHari: getHari, saveShiftHari: saveShiftHari,
  saveKegiatan: saveKegiatan, deleteKegiatan: deleteKegiatan,
  uploadDokumentasi: uploadDokumentasi, updateKeterangan: updateKeterangan,
  deleteDokumentasi: deleteDokumentasi, saveUrutanDokumentasi: saveUrutanDokumentasi,
  getImage: getImage,
  getDashboard: getDashboard, getRekapRhk: getRekapRhk, getReport: getReport, getReportHari: getReportHari,
  getTtd: getTtd, saveTtd: saveTtd
};

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return json_({ ok: true, data: { app: 'SKP Harian API', status: 'aktif' } });
}

/** Perbandingan teks yang tidak bocor lewat waktu eksekusi */
function safeEq_(a, b) {
  a = String(a); b = String(b);
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

function doPost(e) {
  try {
    let req;
    try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
    catch (x) { return json_({ ok: false, error: 'Permintaan tidak valid.' }); }

    const expected = PropertiesService.getScriptProperties().getProperty('API_TOKEN');
    if (!expected || expected.length < 8) {
      return json_({ ok: false, code: 'SETUP', error: 'Kode akses belum dibuat. Jalankan fungsi buatKodeAkses di editor Apps Script.' });
    }
    if (!safeEq_(req.token || '', expected)) {
      Utilities.sleep(800); // memperlambat tebak-tebakan kode
      return json_({ ok: false, code: 'AUTH', error: 'Kode akses salah.' });
    }

    const fn = String(req.fn || '');
    if (!Object.prototype.hasOwnProperty.call(API, fn)) return json_({ ok: false, error: 'Fungsi tidak dikenal.' });
    const data = API[fn].apply(null, Array.isArray(req.args) ? req.args : []);
    return json_({ ok: true, data: data === undefined ? null : data });
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

/** Jalankan SEKALI dari editor: membuat kode akses acak. Lihat hasilnya di Execution log. */
function buatKodeAkses() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let t = '';
  for (let i = 0; i < 24; i++) t += chars.charAt(Math.floor(Math.random() * chars.length));
  PropertiesService.getScriptProperties().setProperty('API_TOKEN', t);
  Logger.log('KODE AKSES BARU: ' + t);
  return t;
}

/* ------------------------------------------------------------
 *  DATABASE HELPER
 * ---------------------------------------------------------- */
function tz_() { return Session.getScriptTimeZone() || 'Asia/Jakarta'; }
function uid_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 12); }
function nowStr_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm:ss'); }
function todayStr_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'); }
function isDate_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
/** Shift berstatus Libur: nama diawali kata "Libur" (tidak peka huruf besar/kecil). Jam shift boleh kosong. */
function isLiburNama_(nama) { return /^\s*libur(\b|$)/i.test(String(nama || '')); }
function isLibur_(shift) { return !!shift && isLiburNama_(shift.nama); }
function shiftHari_(tanggal) {
  const h = readAll_('Harian').filter(function (x) { return x.tanggal === tanggal; })[0];
  return h && h.shiftId ? (readAll_('Shift').filter(function (x) { return x.id === h.shiftId; })[0] || null) : null;
}
function isTime_(s) { return /^\d{2}:\d{2}$/.test(String(s || '')); }

function db_() {
  let ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { ss = null; }
  if (ss) return ss;
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SS_ID');
  if (id) {
    try { return SpreadsheetApp.openById(id); } catch (e) { /* dibuat ulang di bawah */ }
  }
  ss = SpreadsheetApp.create('Database SKP Harian');
  props.setProperty('SS_ID', ss.getId());
  return ss;
}

function sheet_(name) {
  const ss = db_();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    const cols = SCHEMA[name];
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@'); // semua teks, agar tanggal/jam tidak berubah format
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#e8f0fe');
    sh.setFrozenRows(1);
    const def = ss.getSheetByName('Sheet1');
    if (def && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);
  } else {
    if (name === 'RHK') migrateRhk_(sh);
    ensureColumns_(sh, name);
  }
  return sh;
}

/** Tambahkan kolom baru (mis. 'saran') pada sheet lama jika skema bertambah. Dicek sekali per eksekusi. */
const ENSURED_ = {};
function ensureColumns_(sh, name) {
  if (ENSURED_[name]) return;
  ENSURED_[name] = true;
  const cols = SCHEMA[name];
  const hdr = sh.getRange(1, 1, 1, cols.length).getValues()[0];
  cols.forEach(function (c, i) {
    if (hdr[i] === '') {
      sh.getRange(1, i + 1).setValue(c).setFontWeight('bold').setBackground('#e8f0fe');
      sh.getRange(1, i + 1, sh.getMaxRows(), 1).setNumberFormat('@');
    }
  });
}

/** Migrasi sheet RHK lama (kolom periodeSkpId) ke format baru (kolom kode: RHK-1, RHK-2, ...) */
function migrateRhk_(sh) {
  const header = sh.getRange(1, 1, 1, 4).getValues()[0];
  if (String(header[1]) !== 'periodeSkpId') return;
  const last = sh.getLastRow();
  sh.getRange(1, 2).setValue('kode');
  if (last >= 2) {
    const rng = sh.getRange(2, 2, last - 1, 1);
    rng.setNumberFormat('@');
    const vals = [];
    for (let i = 1; i <= last - 1; i++) vals.push(['RHK-' + i]);
    rng.setValues(vals);
  }
}

/** Kode RHK otomatis: RHK-1, RHK-2, dst. (lanjut dari nomor terbesar yang ada) */
function nextRhkKode_() {
  let max = 0;
  readAll_('RHK').forEach(function (r) {
    const m = /^RHK-(\d+)$/.exec(r.kode);
    if (m) max = Math.max(max, Number(m[1]));
  });
  return 'RHK-' + (max + 1);
}

function str_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  return v === null || v === undefined ? '' : String(v);
}

function readAll_(name) {
  const sh = sheet_(name);
  const cols = SCHEMA[name];
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, cols.length).getValues()
    .filter(function (r) { return r.some(function (c) { return c !== ''; }); })
    .map(function (r) {
      const o = {};
      cols.forEach(function (c, i) { o[c] = str_(r[i]); });
      return o;
    });
}

function upsert_(name, obj, keyField) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_(name);
    const cols = SCHEMA[name];
    const row = cols.map(function (c) { return obj[c] === null || obj[c] === undefined ? '' : String(obj[c]); });
    const last = sh.getLastRow();
    let idx = -1;
    if (last >= 2) {
      const ci = cols.indexOf(keyField);
      const vals = sh.getRange(2, ci + 1, last - 1, 1).getValues();
      for (let i = 0; i < vals.length; i++) {
        if (str_(vals[i][0]) === String(obj[keyField])) { idx = i + 2; break; }
      }
    }
    if (idx < 0) {
      idx = last + 1;
      if (idx > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 100);
    }
    const rng = sh.getRange(idx, 1, 1, cols.length);
    rng.setNumberFormat('@');
    rng.setValues([row]);
  } finally {
    lock.releaseLock();
  }
}

function deleteRows_(name, field, value) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_(name);
    const cols = SCHEMA[name];
    const last = sh.getLastRow();
    if (last < 2) return;
    const ci = cols.indexOf(field);
    const vals = sh.getRange(2, ci + 1, last - 1, 1).getValues();
    for (let i = vals.length - 1; i >= 0; i--) {
      if (str_(vals[i][0]) === String(value)) sh.deleteRow(i + 2);
    }
  } finally {
    lock.releaseLock();
  }
}

/* ------------------------------------------------------------
 *  MASTER DATA (Shift, RHK, Periode SKP, Periode Pelaporan, Profil)
 * ---------------------------------------------------------- */
function getProfil_() {
  const o = {};
  PROFIL_KEYS.forEach(function (k) { o[k] = ''; });
  readAll_('Profil').forEach(function (r) { if (PROFIL_KEYS.indexOf(r.key) >= 0) o[r.key] = r.value; });
  return o;
}

function getTeks_() {
  const o = {};
  TEKS_KEYS.forEach(function (k) { o[k] = DEFAULT_TEKS[k]; });
  readAll_('Teks').forEach(function (r) { if (TEKS_KEYS.indexOf(r.key) >= 0) o[r.key] = r.value; });
  return o;
}

function saveTeks(obj) {
  TEKS_KEYS.forEach(function (k) {
    upsert_('Teks', { key: k, value: String(obj[k] === undefined ? '' : obj[k]).trim() }, 'key');
  });
  return getTeks_();
}

function getMasters() {
  return {
    shift: readAll_('Shift'),
    rhk: readAll_('RHK'),
    periodeSkp: readAll_('PeriodeSKP'),
    periodePelaporan: readAll_('PeriodePelaporan'),
    profil: getProfil_(),
    teks: getTeks_()
  };
}

function validateMaster_(table, o) {
  const need = function (f, label) {
    if (!String(o[f] || '').trim()) throw new Error(label + ' wajib diisi.');
  };
  if (table === 'Shift') {
    need('nama', 'Nama shift');
    if (!isLiburNama_(o.nama) && (!isTime_(o.jamMulai) || !isTime_(o.jamSelesai))) throw new Error('Jam mulai dan jam selesai wajib diisi.');
  } else if (table === 'RHK') {
    need('nama', 'RHK');
  } else if (table === 'PeriodeSKP') {
    need('nama', 'Nama periode');
    if (!isDate_(o.mulai) || !isDate_(o.selesai)) throw new Error('Tanggal mulai dan selesai wajib diisi.');
    if (o.mulai > o.selesai) throw new Error('Tanggal mulai tidak boleh setelah tanggal selesai.');
  } else if (table === 'PeriodePelaporan') {
    need('nama', 'Nama periode pelaporan');
    need('periodeSkpId', 'Periode SKP');
    if (!isDate_(o.mulai) || !isDate_(o.selesai)) throw new Error('Tanggal mulai dan selesai wajib diisi.');
    if (o.mulai > o.selesai) throw new Error('Tanggal mulai tidak boleh setelah tanggal selesai.');
  }
}

function saveMaster(table, obj) {
  if (MASTER_TABLES.indexOf(table) < 0) throw new Error('Tabel tidak dikenal.');
  validateMaster_(table, obj);
  const clean = {};
  SCHEMA[table].forEach(function (c) { clean[c] = obj[c] === undefined ? '' : String(obj[c]).trim(); });
  if (table === 'Shift' && isLiburNama_(clean.nama)) { clean.jamMulai = ''; clean.jamSelesai = ''; }
  if (table === 'RHK') {
    // kode selalu dibuat server: RHK baru → nomor berikutnya, RHK lama → kode tetap
    const old = clean.id ? readAll_('RHK').filter(function (r) { return r.id === clean.id; })[0] : null;
    clean.kode = old && old.kode ? old.kode : nextRhkKode_();
  }
  if (!clean.id) clean.id = uid_();
  upsert_(table, clean, 'id');
  return getMasters();
}

function deleteMaster(table, id) {
  if (MASTER_TABLES.indexOf(table) < 0) throw new Error('Tabel tidak dikenal.');
  if (table === 'Shift' && readAll_('Harian').some(function (h) { return h.shiftId === id; }))
    throw new Error('Shift masih dipakai pada data harian, tidak bisa dihapus.');
  if (table === 'RHK' && readAll_('Kegiatan').some(function (k) { return k.rhkId === id; }))
    throw new Error('RHK masih dipakai pada kegiatan, tidak bisa dihapus.');
  if (table === 'PeriodeSKP') {
    if (readAll_('PeriodePelaporan').some(function (p) { return p.periodeSkpId === id; }))
      throw new Error('Periode SKP masih dipakai Periode Pelaporan. Hapus periode pelaporannya terlebih dahulu.');
  }
  deleteRows_(table, 'id', id);
  return getMasters();
}

function saveProfil(obj) {
  PROFIL_KEYS.forEach(function (k) {
    upsert_('Profil', { key: k, value: String(obj[k] || '').trim() }, 'key');
  });
  return getProfil_();
}

/* ------------------------------------------------------------
 *  INPUT HARIAN (Shift per hari, Kegiatan, Dokumentasi per tanggal)
 * ---------------------------------------------------------- */
/** Urutan dokumentasi: kolom 'urutan' (1,2,3...), lalu waktu unggah. Data lama tanpa urutan ditaruh di akhir menurut waktu unggah. */
function sortDok_(arr) {
  const key = function (d) { const n = parseInt(d.urutan, 10); return isNaN(n) ? Infinity : n; };
  return arr.slice().sort(function (a, b) {
    const ka = key(a), kb = key(b);
    if (ka !== kb) return ka < kb ? -1 : 1;
    return a.createdAt < b.createdAt ? -1 : (a.createdAt > b.createdAt ? 1 : 0);
  });
}

/** Urutkan kegiatan menurut jam. Untuk shift yang melewati tengah malam (mis. 22:00-06:00),
 *  kegiatan dengan jam mulai <= jam selesai shift dianggap hari berikutnya, sehingga urutannya
 *  22:00, 23:30, lalu 00:30, 02:00, 05:00 (bukan terbalik). */
function sortKegiatan_(arr, shift) {
  const lintas = !!shift && shift.jamSelesai <= shift.jamMulai;
  const key = function (k) { return (lintas && k.jamMulai <= shift.jamSelesai ? '1' : '0') + k.jamMulai; };
  return arr.slice().sort(function (a, b) {
    const x = key(a), y = key(b);
    return x < y ? -1 : (x > y ? 1 : 0);
  });
}

function getHari(tanggal) {
  if (!isDate_(tanggal)) throw new Error('Format tanggal tidak valid.');
  const h = readAll_('Harian').filter(function (x) { return x.tanggal === tanggal; })[0] || { shiftId: '' };
  const shiftHari = h.shiftId ? readAll_('Shift').filter(function (x) { return x.id === h.shiftId; })[0] : null;
  const keg = sortKegiatan_(readAll_('Kegiatan').filter(function (x) { return x.tanggal === tanggal; }), shiftHari);
  const dok = sortDok_(readAll_('Dokumentasi').filter(function (x) { return x.tanggal === tanggal; }));
  return { tanggal: tanggal, shiftId: h.shiftId || '', kegiatan: keg, dokumentasi: dok };
}

function saveShiftHari(tanggal, shiftId) {
  if (!isDate_(tanggal)) throw new Error('Format tanggal tidak valid.');
  if (!shiftId) throw new Error('Shift wajib dipilih.');
  const sh = readAll_('Shift').filter(function (s) { return s.id === shiftId; })[0];
  if (!sh) throw new Error('Shift tidak ditemukan.');
  if (isLibur_(sh) && (readAll_('Kegiatan').some(function (k) { return k.tanggal === tanggal; }) ||
                       readAll_('Dokumentasi').some(function (d) { return d.tanggal === tanggal; })))
    throw new Error('Tanggal ini sudah berisi kegiatan atau dokumentasi. Hapus dulu semuanya sebelum memilih shift Libur.');
  upsert_('Harian', { tanggal: tanggal, shiftId: shiftId, catatan: '' }, 'tanggal');
  return true;
}

/** Shift wajib dipilih sebelum kegiatan atau dokumentasi disimpan pada suatu tanggal */
function requireShift_(tanggal) {
  const h = readAll_('Harian').filter(function (x) { return x.tanggal === tanggal; })[0];
  if (!h || !h.shiftId) throw new Error('Pilih shift pada tanggal ini terlebih dahulu.');
  if (isLibur_(shiftHari_(tanggal))) throw new Error('Tanggal ini berstatus Libur, kegiatan dan dokumentasi tidak dapat diisi.');
}

function saveKegiatan(obj) {
  if (!isDate_(obj.tanggal)) throw new Error('Tanggal tidak valid.');
  if (!isTime_(obj.jamMulai) || !isTime_(obj.jamSelesai)) throw new Error('Rentang jam kegiatan wajib diisi.');
  if (obj.jamMulai === obj.jamSelesai) throw new Error('Jam mulai dan jam selesai tidak boleh sama.');
  if (!String(obj.uraian || '').trim()) throw new Error('Uraian kegiatan wajib diisi.');
  if (!obj.rhkId) throw new Error('RHK wajib dipilih.');
  requireShift_(obj.tanggal);
  const rec = {
    id: obj.id || uid_(),
    tanggal: obj.tanggal,
    jamMulai: obj.jamMulai,
    jamSelesai: obj.jamSelesai,
    uraian: String(obj.uraian).trim(),
    rhkId: obj.rhkId,
    createdAt: obj.createdAt || nowStr_()
  };
  upsert_('Kegiatan', rec, 'id');
  return getHari(obj.tanggal);
}

function deleteKegiatan(id, tanggal) {
  deleteRows_('Kegiatan', 'id', id);
  return getHari(tanggal);
}

/** Folder dokumentasi di Drive (dibuat otomatis) */
function folder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('FOLDER_ID');
  if (id) {
    try {
      const f = DriveApp.getFolderById(id);
      if (!f.isTrashed()) return f;
    } catch (e) { /* buat ulang */ }
  }
  const f = DriveApp.createFolder('SKP Harian - Dokumentasi');
  props.setProperty('FOLDER_ID', f.getId());
  return f;
}

/** Upload SATU foto untuk satu tanggal (dipanggil berurutan dari client) */
function uploadDokumentasi(tanggal, file) {
  if (!isDate_(tanggal)) throw new Error('Tanggal tidak valid.');
  if (!file || !file.data) throw new Error('File kosong.');
  requireShift_(tanggal);
  const safe = String(file.name || 'foto').replace(/[^\w.\-]+/g, '_');
  const blob = Utilities.newBlob(Utilities.base64Decode(file.data), file.mime || 'image/jpeg', tanggal + '_' + safe);
  const f = folder_().createFile(blob);
  // urutan: rapikan data lama (tanpa nomor) lalu taruh foto baru di akhir
  const existing = sortDok_(readAll_('Dokumentasi').filter(function (d) { return d.tanggal === tanggal; }));
  let maxUrut = 0;
  existing.forEach(function (d, i) {
    if (parseInt(d.urutan, 10) > 0) { maxUrut = Math.max(maxUrut, parseInt(d.urutan, 10)); return; }
    d.urutan = String(Math.max(maxUrut, i) + 1); maxUrut = Number(d.urutan);
    upsert_('Dokumentasi', d, 'id');
  });
  const rec = {
    id: uid_(),
    tanggal: tanggal,
    fileId: f.getId(),
    nama: safe,
    keterangan: String(file.keterangan || '').trim(),
    createdAt: nowStr_() + '.' + Utilities.formatString('%03d', Math.floor(Math.random() * 1000)),
    urutan: String(maxUrut + 1)
  };
  upsert_('Dokumentasi', rec, 'id');
  return rec.id;
}

/** Simpan urutan foto pada satu tanggal. ids = daftar id dokumentasi sesuai urutan yang diinginkan. */
function saveUrutanDokumentasi(tanggal, ids) {
  if (!isDate_(tanggal)) throw new Error('Format tanggal tidak valid.');
  ids = (ids || []).map(String);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_('Dokumentasi');
    const cols = SCHEMA.Dokumentasi;
    const last = sh.getLastRow();
    if (last < 2) return true;
    const iId = cols.indexOf('id'), iTgl = cols.indexOf('tanggal'), iUr = cols.indexOf('urutan');
    const rows = sh.getRange(2, 1, last - 1, cols.length).getValues();
    let extra = ids.length;
    rows.forEach(function (r, i) {
      if (str_(r[iTgl]) !== tanggal) return;
      const pos = ids.indexOf(str_(r[iId]));
      const n = pos >= 0 ? pos + 1 : ++extra;   // foto yang tidak ada di daftar ditaruh di akhir
      const cell = sh.getRange(i + 2, iUr + 1);
      cell.setNumberFormat('@');
      cell.setValue(String(n));
    });
  } finally {
    lock.releaseLock();
  }
  return getHari(tanggal);
}

function updateKeterangan(id, keterangan) {
  const rec = readAll_('Dokumentasi').filter(function (d) { return d.id === id; })[0];
  if (!rec) throw new Error('Dokumentasi tidak ditemukan.');
  rec.keterangan = String(keterangan || '').trim();
  upsert_('Dokumentasi', rec, 'id');
  return true;
}

function deleteDokumentasi(id, tanggal) {
  const rec = readAll_('Dokumentasi').filter(function (d) { return d.id === id; })[0];
  if (rec) {
    try { DriveApp.getFileById(rec.fileId).setTrashed(true); } catch (e) { /* file sudah tidak ada */ }
    deleteRows_('Dokumentasi', 'id', id);
  }
  return getHari(tanggal);
}

/** Ambil gambar sebagai data-URL (lazy-load dari client) */
function getImage(fileId, thumb) {
  try {
    const f = DriveApp.getFileById(fileId);
    let b = null;
    if (thumb) { try { b = f.getThumbnail(); } catch (e) { b = null; } }
    if (!b) b = f.getBlob();
    return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
  } catch (e) {
    return '';
  }
}

/* ------------------------------------------------------------
 *  DASHBOARD
 * ---------------------------------------------------------- */
function getDashboard(ym) {
  if (!/^\d{4}-\d{2}$/.test(String(ym))) throw new Error('Format bulan tidak valid.');
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  const totalDays = new Date(y, m, 0).getDate();
  const today = todayStr_();

  const keg = readAll_('Kegiatan').filter(function (k) { return k.tanggal.indexOf(ym) === 0; });
  const dok = readAll_('Dokumentasi').filter(function (d) { return d.tanggal.indexOf(ym) === 0; });
  const harian = readAll_('Harian').filter(function (h) { return h.tanggal.indexOf(ym) === 0; });
  const shiftMap = {};
  readAll_('Shift').forEach(function (s) { shiftMap[s.id] = s.nama; });
  const shiftNama = shiftMap;

  const days = [];
  let terisi = 0, hariKerja = 0, hariKerjaBerjalan = 0, jmlLibur = 0;
  const belum = [];
  for (let d = 1; d <= totalDays; d++) {
    const t = ym + '-' + (d < 10 ? '0' + d : d);
    const dow = new Date(y, m - 1, d).getDay();
    const nk = keg.filter(function (k) { return k.tanggal === t; }).length;
    const nd = dok.filter(function (x) { return x.tanggal === t; }).length;
    const h = harian.filter(function (x) { return x.tanggal === t; })[0];
    const libur = !!(h && h.shiftId && isLiburNama_(shiftNama[h.shiftId]));
    const weekday = true; // semua hari (termasuk Sabtu dan Minggu) adalah hari kerja, karena sistem shift 24 jam
    if (weekday) hariKerja++;
    if (libur) jmlLibur++;
    if (weekday && t <= today && !libur) hariKerjaBerjalan++;   // hari libur tidak dihitung sebagai hari yang harus dilaporkan
    if (nk > 0) terisi++;
    if (weekday && t <= today && nk === 0 && !libur) belum.push(t);
    days.push({
      tanggal: t, d: d, dow: dow, weekday: weekday,
      kegiatan: nk, dokumentasi: nd,
      shift: h && h.shiftId ? (shiftMap[h.shiftId] || '') : '',
      terisi: nk > 0,
      libur: libur
    });
  }
  return {
    ym: ym, today: today, days: days,
    ringkasan: {
      terisi: terisi,
      hariKerja: hariKerja,
      hariKerjaBerjalan: hariKerjaBerjalan,
      totalKegiatan: keg.length,
      totalDokumentasi: dok.length,
      libur: jmlLibur,
      belum: belum
    }
  };
}

/* ------------------------------------------------------------
 *  REKAP PER RHK
 *  awal / akhir (yyyy-MM-dd) membatasi rentang tanggal; keduanya kosong = semua waktu.
 *  Setiap RHK dikembalikan (juga yang belum punya kegiatan) beserta rincian kegiatannya.
 * ---------------------------------------------------------- */
function getRekapRhk(awal, akhir) {
  awal = String(awal || ''); akhir = String(akhir || '');
  if (awal && !isDate_(awal)) throw new Error('Tanggal awal tidak valid.');
  if (akhir && !isDate_(akhir)) throw new Error('Tanggal akhir tidak valid.');
  if (awal && akhir && awal > akhir) throw new Error('Tanggal awal tidak boleh setelah tanggal akhir.');

  const shiftMap = {};
  readAll_('Shift').forEach(function (x) { shiftMap[x.id] = x; });
  const harianMap = {};
  readAll_('Harian').forEach(function (h) { harianMap[h.tanggal] = h.shiftId; });
  const rhkAll = readAll_('RHK');
  const rhkIds = {};
  rhkAll.forEach(function (r) { rhkIds[r.id] = true; });

  const keg = readAll_('Kegiatan').filter(function (k) {
    return (!awal || k.tanggal >= awal) && (!akhir || k.tanggal <= akhir);
  });
  const perRhk = {}, perTanggal = {};
  keg.forEach(function (k) {
    (perRhk[k.rhkId] = perRhk[k.rhkId] || []).push(k);
    (perTanggal[k.tanggal] = perTanggal[k.tanggal] || []).push(k);
  });
  // urutan jam sesuai shift hari itu (shift malam: lewat tengah malam dihitung belakangan)
  const urutan = {};
  Object.keys(perTanggal).forEach(function (t) {
    const sh = harianMap[t] ? shiftMap[harianMap[t]] : null;
    sortKegiatan_(perTanggal[t], sh).forEach(function (k, i) { urutan[k.id] = i; });
  });

  const list = rhkAll.slice().sort(function (a, b) { return rhkNum_(a.kode) - rhkNum_(b.kode); }).map(function (r) {
    const rows = (perRhk[r.id] || []).slice().sort(function (a, b) {
      return a.tanggal < b.tanggal ? -1 : a.tanggal > b.tanggal ? 1 : urutan[a.id] - urutan[b.id];
    });
    const hari = {};
    rows.forEach(function (k) { hari[k.tanggal] = true; });
    return {
      id: r.id, kode: r.kode, nama: r.nama, indikator: r.indikator,
      jumlah: rows.length,
      hari: Object.keys(hari).length,
      pertama: rows.length ? rows[0].tanggal : '',
      terakhir: rows.length ? rows[rows.length - 1].tanggal : '',
      kegiatan: rows.map(function (k) {
        const sid = harianMap[k.tanggal], sh = sid ? shiftMap[sid] : null;
        return { id: k.id, tanggal: k.tanggal, jamMulai: k.jamMulai, jamSelesai: k.jamSelesai, uraian: k.uraian, shift: sh ? sh.nama : '' };
      })
    };
  });
  const tanpa = keg.filter(function (k) { return !rhkIds[k.rhkId]; }).length;
  return { awal: awal, akhir: akhir, total: keg.length, tanpaRhk: tanpa, rhk: list };
}

/* ------------------------------------------------------------
 *  REPORT (Laporan Harian)
 * ---------------------------------------------------------- */
function reportCtx_() {
  const rhkMap = {}, shiftMap = {}, skpMap = {};
  readAll_('RHK').forEach(function (r) { rhkMap[r.id] = r; });
  readAll_('Shift').forEach(function (s) { shiftMap[s.id] = s; });
  const skpList = readAll_('PeriodeSKP');
  skpList.forEach(function (s) { skpMap[s.id] = s; });
  return {
    rhkMap: rhkMap, shiftMap: shiftMap, skpMap: skpMap, skpList: skpList,
    harian: readAll_('Harian'),
    kegiatan: readAll_('Kegiatan'),
    dokumentasi: readAll_('Dokumentasi'),
    pelaporan: readAll_('PeriodePelaporan')
  };
}

function rhkNum_(kode) {
  const m = /(\d+)/.exec(String(kode || ''));
  return m ? Number(m[1]) : 0;
}

/** Susun data satu hari. Mengembalikan {day} atau {error}. pp = periode pelaporan (opsional) */
function buildDay_(ctx, tanggal, pp) {
  const hl = ctx.harian.filter(function (x) { return x.tanggal === tanggal; })[0];
  if (hl && hl.shiftId && isLibur_(ctx.shiftMap[hl.shiftId])) return { error: 'libur', libur: true };
  let keg = ctx.kegiatan.filter(function (k) { return k.tanggal === tanggal; });
  if (!keg.length) return { error: 'belum ada kegiatan' };

  const h = ctx.harian.filter(function (x) { return x.tanggal === tanggal; })[0];
  const sh = h && h.shiftId ? ctx.shiftMap[h.shiftId] : null;
  if (!sh) return { error: 'shift belum dipilih' };
  keg = sortKegiatan_(keg, sh);   // shift malam: urutan 22:00 ... 23:30, 00:30 ... 05:00

  if (!pp) pp = ctx.pelaporan.filter(function (p) { return p.mulai <= tanggal && tanggal <= p.selesai; })[0];
  if (!pp) return { error: 'tidak masuk dalam Periode Pelaporan mana pun' };

  let skp = ctx.skpMap[pp.periodeSkpId] || null;
  if (!skp) skp = ctx.skpList.filter(function (s) { return s.mulai <= tanggal && tanggal <= s.selesai; })[0] || null;

  const used = {};
  keg.forEach(function (k) { const r = ctx.rhkMap[k.rhkId]; if (r) used[r.id] = r; });
  const rhk = Object.keys(used).map(function (id) { return used[id]; })
    .sort(function (a, b) { return rhkNum_(a.kode) - rhkNum_(b.kode); }) // urut RHK-1, RHK-2, ...
    .map(function (r) { return { kode: r.kode, nama: r.nama, indikator: r.indikator, saran: r.saran }; });

  return {
    day: {
      tanggal: tanggal,
      shift: { nama: sh.nama, jamMulai: sh.jamMulai, jamSelesai: sh.jamSelesai },
      periodePelaporan: pp.nama,
      periodeSkp: skp ? { nama: skp.nama, mulai: skp.mulai, selesai: skp.selesai } : null,
      kegiatan: keg.map(function (k) {
        const r = ctx.rhkMap[k.rhkId];
        return { jamMulai: k.jamMulai, jamSelesai: k.jamSelesai, uraian: k.uraian, rhkKode: r ? r.kode : '' };
      }),
      rhk: rhk,
      dokumentasi: sortDok_(ctx.dokumentasi.filter(function (d) { return d.tanggal === tanggal; }))
        .map(function (d) { return { fileId: d.fileId, keterangan: d.keterangan }; })
    }
  };
}

/** Laporan harian untuk SATU tanggal. Gagal jika shift atau kegiatan belum ada. */
function getReportHari(tanggal) {
  if (!isDate_(tanggal)) throw new Error('Format tanggal tidak valid.');
  const r = buildDay_(reportCtx_(), tanggal, null);
  if (r.libur) throw new Error('Tidak ada laporan pada tanggal ini karena berstatus Libur.');
  if (r.error) throw new Error('Laporan tanggal ini tidak dapat dibuat: ' + r.error + '.');
  return { profil: getProfil_(), teks: getTeks_(), days: [r.day], skipped: [] };
}

/** Semua laporan harian dalam satu Periode Pelaporan (tanggal yang tidak lengkap dilewati dan dilaporkan) */
function getReport(periodeId) {
  const ctx = reportCtx_();
  const pp = ctx.pelaporan.filter(function (x) { return x.id === periodeId; })[0];
  if (!pp) throw new Error('Periode pelaporan tidak ditemukan.');

  const set = {};
  ctx.kegiatan.concat(ctx.dokumentasi).forEach(function (x) {
    if (x.tanggal >= pp.mulai && x.tanggal <= pp.selesai) set[x.tanggal] = 1;
  });
  // tanggal berstatus Libur dalam periode ikut didaftarkan agar muncul sebagai peringatan, bukan hilang diam-diam
  ctx.harian.forEach(function (h) {
    if (h.tanggal >= pp.mulai && h.tanggal <= pp.selesai && h.shiftId && isLibur_(ctx.shiftMap[h.shiftId])) set[h.tanggal] = 1;
  });
  const dates = Object.keys(set).sort();

  const days = [], skipped = [];
  dates.forEach(function (t) {
    const r = buildDay_(ctx, t, pp);
    if (r.error) skipped.push({ tanggal: t, alasan: r.libur ? 'libur, tidak ada laporan' : r.error, libur: !!r.libur });
    else days.push(r.day);
  });
  if (!days.length) {
    throw new Error('Belum ada laporan harian yang lengkap (shift dan kegiatan) pada periode ini.');
  }
  return { profil: getProfil_(), teks: getTeks_(), periode: pp, days: days, skipped: skipped };
}

/* ------------------------------------------------------------
 *  TANDA TANGAN  (disimpan di Drive pemilik, bukan di repo publik)
 * ---------------------------------------------------------- */
function getTtd() {
  const id = PropertiesService.getScriptProperties().getProperty('TTD_FILE_ID');
  if (!id) return '';
  try {
    const b = DriveApp.getFileById(id).getBlob();
    return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
  } catch (e) {
    return '';
  }
}

/** file = {mime, data(base64)}; file kosong/null = hapus tanda tangan */
function saveTtd(file) {
  const props = PropertiesService.getScriptProperties();
  const old = props.getProperty('TTD_FILE_ID');
  let newId = '';
  if (file && file.data) {
    if (String(file.data).length > 3000000) throw new Error('File tanda tangan terlalu besar (maksimal sekitar 2 MB).');
    const mime = /^image\/(png|jpeg)$/.test(file.mime) ? file.mime : 'image/png';
    const blob = Utilities.newBlob(Utilities.base64Decode(file.data), mime, 'tanda-tangan.' + (mime === 'image/png' ? 'png' : 'jpg'));
    newId = folder_().createFile(blob).getId();
    props.setProperty('TTD_FILE_ID', newId);
  } else {
    props.deleteProperty('TTD_FILE_ID');
  }
  if (old && old !== newId) { try { DriveApp.getFileById(old).setTrashed(true); } catch (e) { /* sudah tidak ada */ } }
  return getTtd();
}

