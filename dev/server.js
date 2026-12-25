/**
 * Server pengembangan lokal (tanpa paket tambahan):
 *   node dev/server.js          lalu buka  http://localhost:8080
 *
 * - Menyajikan situs statis dari folder induk.
 * - Menyediakan /api yang menjalankan apps-script/Code.gs ASLI dengan layanan Google tiruan (data di memori).
 * - Mengisi data contoh agar semua halaman langsung bisa dicoba.
 * Kode akses: dev-token-123
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { createGas } = require('./gas-mock');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT || 8080);
const TOKEN = 'dev-token-123';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon'
};

const gas = createGas(path.join(ROOT, 'apps-script', 'Code.gs'), { token: TOKEN });

/* ---------- gambar contoh (PNG polos) ---------- */
function png(w, h, rgb) {
  const crc = (buf) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xFFFFFFFF; for (const b of buf) x = t[(x ^ b) & 0xFF] ^ (x >>> 8); return (x ^ 0xFFFFFFFF) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, (_, i) => [Math.min(255, rgb[0] + i / 4), rgb[1], rgb[2]]).flat())]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function seed() {
  const c = (fn, ...a) => { const r = gas.call(fn, a); if (!r.ok) throw new Error(fn + ': ' + r.error); return r.data; };
  c('saveProfil', { nama: 'JOKO SANTOSO', namaGelar: 'JOKO SANTOSO, S.Ak.', nip: '199907172026211047', pangkat: 'Penata Muda / IX',
    jabatan: 'Penata Layanan Operasional (Wali Asrama)', sebutan: 'Wali Asrama', unit: 'Sekolah Rakyat Terintegrasi 1 Kabupaten Jombang', kota: 'Jombang' });
  const sh = {};
  [['Pagi', '07:00', '15:00'], ['Sore', '15:00', '22:00'], ['Malam', '22:00', '06:00'], ['Libur', '', '']].forEach(([n, a, b]) => {
    const m = c('saveMaster', 'Shift', { nama: n, jamMulai: a, jamSelesai: b }); sh[n] = m.shift.find((x) => x.nama === n).id;
  });
  const y = new Date().getFullYear();
  const skp = c('saveMaster', 'PeriodeSKP', { nama: 'SKP Tahun ' + y, mulai: y + '-01-01', selesai: y + '-12-31' }).periodeSkp[0];
  const mm = new Date(); const ym = mm.getFullYear() + '-' + String(mm.getMonth() + 1).padStart(2, '0');
  const last = new Date(mm.getFullYear(), mm.getMonth() + 1, 0).getDate();
  c('saveMaster', 'PeriodePelaporan', { nama: 'Laporan bulan ini', mulai: ym + '-01', selesai: ym + '-' + String(last).padStart(2, '0'), periodeSkpId: skp.id });
  const rhk = {};
  [['Tersedianya dokumen pemeliharaan fasilitas asrama yang sesuai dengan ketentuan', 'Jumlah dokumen pemeliharaan fasilitas asrama sesuai ketentuan', 'pemeliharaan fasilitas asrama terus dilakukan secara rutin'],
   ['Tersedianya laporan pembinaan penghuni asrama berupa kegiatan keagamaan dan keterampilan hidup', 'Jumlah laporan pembinaan penghuni asrama', 'pendampingan kegiatan keagamaan terus dijaga kualitasnya'],
   ['Tersedianya laporan penerapan disiplin dan tata tertib asrama yang dievaluasi secara berkala', 'Jumlah laporan penerapan disiplin', 'penerapan disiplin terus dievaluasi secara berkala']
  ].forEach(([nama, indikator, saran], i) => { const m = c('saveMaster', 'RHK', { nama, indikator, saran }); rhk[i] = m.rhk.find((x) => x.nama === nama).id; });
  // hari-hari terakhir
  const today = new Date();
  for (let d = 6; d >= 0; d--) {
    const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - d);
    const t = dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
    if (dt.getMonth() !== today.getMonth() || d === 4) continue; // satu hari dibiarkan kosong
    if (d === 3) { c('saveShiftHari', t, sh.Libur); continue; } // satu hari libur
    const night = d === 1;
    c('saveShiftHari', t, night ? sh.Malam : sh.Pagi);
    const rows = night
      ? [['23:00', '00:30', 'Monitoring tidur siswa dan patroli lorong asrama.', 2], ['22:00', '23:00', 'Apel malam dan pengecekan kehadiran siswa.', 2], ['00:30', '05:30', 'Patroli berkala dan pengecekan kondisi kamar.', 0]]
      : [['07:00', '08:30', 'Mengikuti upacara bendera bersama siswa.', 2], ['10:30', '11:30', 'Pengecekan kamar mandi dan jemuran asrama.', 0], ['12:00', '13:00', 'Pendampingan makan siang siswa secara tertib.', 1]];
    rows.forEach(([a, b, u, r]) => c('saveKegiatan', { tanggal: t, jamMulai: a, jamSelesai: b, uraian: u, rhkId: rhk[r] }));
    if (d % 2 === 0) [[200, 90, 70], [60, 140, 110]].forEach((rgb, i) =>
      c('uploadDokumentasi', t, { name: 'foto' + (i + 1) + '.png', mime: 'image/png', data: png(240, 180, rgb).toString('base64'), keterangan: 'Dokumentasi kegiatan ' + (i + 1) }));
  }
}

if (require.main === module) {
  seed();
  http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'POST' && url.pathname === '/api') {
      const chunks = []; req.on('data', (d) => chunks.push(d));
      req.on('end', () => {
        const out = gas.ctx.doPost({ postData: { contents: Buffer.concat(chunks).toString('utf8') } }).getContent();
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' }); res.end(out);
      });
      return;
    }
    if (url.pathname === '/config.js') {
      res.writeHead(200, { 'Content-Type': MIME['.js'] });
      return res.end("window.SKP_CONFIG = { API_URL: 'http://localhost:" + PORT + "/api' };");
    }
    let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
    if (p.endsWith(path.sep) || p === '.') p = path.join(p, 'index.html');
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || /[\\/](dev|apps-script)[\\/]/.test(file)) { res.writeHead(404); return res.end('Tidak ditemukan'); }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); return res.end('Tidak ditemukan'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(buf);
    });
  }).listen(PORT, () => console.log('SKP Harian (dev) berjalan di http://localhost:' + PORT + '  |  kode akses: ' + TOKEN));
}

module.exports = { gas, seed };
