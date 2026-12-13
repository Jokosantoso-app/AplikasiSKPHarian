/* =====================================================================
   SKP Harian - bagian bersama semua halaman
   - helper tanggal/teks
   - gs(): memanggil API Apps Script lewat fetch (pengganti google.script.run)
   - layar masuk (alamat API + kode akses), tombol keluar
   - PWA: pendaftaran service worker dan tombol Pasang aplikasi
   ===================================================================== */
var BULAN = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
var HARI = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
function $(id){ return document.getElementById(id); }
function pad(n){ return n < 10 ? '0' + n : '' + n; }
function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function todayStr(){ var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function parseD(s){ var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
function fmtTgl(s){ if(!s) return ''; var d = parseD(s); return d.getDate() + ' ' + BULAN[d.getMonth()] + ' ' + d.getFullYear(); }
function fmtTglHari(s){ if(!s) return ''; var d = parseD(s); return HARI[d.getDay()] + ', ' + fmtTgl(s); }
function addDays(s, n){ var d = parseD(s); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function errMsg(e){ return (e && e.message) ? e.message.replace(/^Error:\s*/, '') : String(e); }

/* parameter di alamat halaman, mis. input.html?tanggal=2026-11-18 */
var PARAMS = (function(){
  var o = {};
  try { new URLSearchParams(location.search).forEach(function(v, k){ o[k] = v; }); } catch (e) {}
  return o;
})();

/* ---------- penyimpanan lokal (aman bila diblokir browser) ---------- */
function lsGet(k){ try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v){ try { localStorage.setItem(k, v); } catch (e) {} }
function lsDel(k){ try { localStorage.removeItem(k); } catch (e) {} }

/* ---------- toast ---------- */
var _tt;
function toast(msg, isErr){
  var t = $('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.className = isErr ? 'err' : ''; t.style.display = 'block';
  clearTimeout(_tt); _tt = setTimeout(function(){ t.style.display = 'none'; }, isErr ? 5500 : 2600);
}

/* ---------- API ---------- */
function apiUrl(){
  var c = window.SKP_CONFIG && window.SKP_CONFIG.API_URL;
  return c || lsGet('skp_api') || '';
}
function getToken(){ return lsGet('skp_token') || ''; }

/* POST teks JSON (tanpa header khusus) supaya browser tidak mengirim preflight CORS ke Apps Script */
function post_(url, body){
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
    redirect: 'follow'
  }).then(function(r){ return r.text(); }).then(function(t){
    try { return JSON.parse(t); }
    catch (e) { throw new Error('Balasan server tidak dikenali. Pastikan alamat API benar dan akses web app diatur "Siapa saja" (Anyone).'); }
  }, function(){
    throw new Error(navigator.onLine === false ? 'Anda sedang offline. Sambungkan internet lalu coba lagi.' : 'Tidak dapat terhubung ke server. Periksa koneksi internet dan alamat API.');
  });
}

var NEVER = function(){ return new Promise(function(){}); };   // menahan proses sampai halaman dimuat ulang setelah masuk

function gs(fn){
  var args = Array.prototype.slice.call(arguments, 1);
  var url = apiUrl(), token = getToken();
  if (!url || !token) { showLogin(); return NEVER(); }
  return post_(url, { fn: fn, args: args, token: token }).then(function(j){
    if (j && j.ok) return j.data;
    if (j && j.code === 'AUTH') { lsDel('skp_token'); showLogin('Kode akses tidak berlaku. Masukkan kembali.'); return NEVER(); }
    throw new Error((j && j.error) || 'Terjadi kesalahan pada server.');
  });
}

/* ---------- layar masuk ---------- */
function showLogin(msg){
  if ($('loginBg')) { if (msg) $('loginErr').textContent = msg; return; }
  var needUrl = !(window.SKP_CONFIG && window.SKP_CONFIG.API_URL);
  var bg = document.createElement('div');
  bg.className = 'modal-bg show'; bg.id = 'loginBg';
  bg.innerHTML =
    '<form class="modal" id="loginForm" autocomplete="off">' +
    '<h2>Masuk ke SKP Harian</h2>' +
    '<p class="sub" style="margin:-8px 0 16px">Masukkan kode akses yang Anda buat di Apps Script.</p>' +
    (needUrl ? '<div style="margin-bottom:14px"><label for="lgUrl">Alamat API</label>' +
      '<input id="lgUrl" type="url" inputmode="url" placeholder="https://script.google.com/macros/s/.../exec" value="' + esc(lsGet('skp_api') || '') + '" required>' +
      '<p class="hint">URL web app Apps Script, berakhiran /exec.</p></div>' : '') +
    '<div><label for="lgTok">Kode akses</label><input id="lgTok" type="password" autocomplete="current-password" required></div>' +
    '<p id="loginErr" class="hint" style="color:var(--bad);min-height:20px;margin-top:10px">' + esc(msg || '') + '</p>' +
    '<div class="foot"><button class="btn" id="lgGo" type="submit">Masuk</button></div>' +
    '</form>';
  document.body.appendChild(bg);
  setTimeout(function(){ var f = $(needUrl && !$('lgUrl').value ? 'lgUrl' : 'lgTok'); if (f) f.focus(); }, 50);
  $('loginForm').onsubmit = function(ev){
    ev.preventDefault();
    var url = needUrl ? $('lgUrl').value.trim() : apiUrl();
    var tok = $('lgTok').value.trim();
    if (!/^https?:\/\//.test(url)) { $('loginErr').textContent = 'Alamat API harus diawali https://'; return; }
    var b = $('lgGo'); b.disabled = true; $('loginErr').textContent = 'Memeriksa...';
    post_(url, { fn: 'ping', args: [], token: tok }).then(function(j){
      if (j && j.ok) { if (needUrl) lsSet('skp_api', url); lsSet('skp_token', tok); location.reload(); return; }
      $('loginErr').textContent = (j && j.error) || 'Gagal masuk.';
    }).catch(function(e){ $('loginErr').textContent = errMsg(e); })
      .then(function(){ b.disabled = false; });
  };
}
function logout(){ lsDel('skp_token'); location.reload(); }

/* ---------- PWA ---------- */
var deferredInstall = null;
window.addEventListener('beforeinstallprompt', function(e){ e.preventDefault(); deferredInstall = e; syncInstallBtn(); });
window.addEventListener('appinstalled', function(){ deferredInstall = null; syncInstallBtn(); toast('Aplikasi terpasang'); });
function isStandalone(){ return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true; }
function isIOS(){ return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
function syncInstallBtn(){
  var b = $('btnInstall'); if (!b) return;
  b.hidden = isStandalone() || !(deferredInstall || isIOS());
}
document.addEventListener('DOMContentLoaded', function(){
  var b = $('btnInstall');
  if (b) b.addEventListener('click', function(){
    if (deferredInstall) { deferredInstall.prompt(); deferredInstall.userChoice.then(function(){ deferredInstall = null; syncInstallBtn(); }); }
    else toast('Di iPhone/iPad: ketuk tombol Bagikan, lalu pilih "Tambah ke Layar Utama".');
  });
  var o = $('btnLogout'); if (o) o.addEventListener('click', logout);
  syncInstallBtn();
});
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function(){ navigator.serviceWorker.register('sw.js').catch(function(){}); });
}
