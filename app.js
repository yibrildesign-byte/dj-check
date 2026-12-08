/* DJ Check — no login. Song list comes from library.json (pushed from the Mac every 15 min);
   charts, search and previews come from the public Deezer API, used only as a song-name reference. */
{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem('djc2.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('djc2.' + k, JSON.stringify(v)); } catch (e) {} }
};

/* ---------- matching ---------- */
const strip = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
const clean = s => strip(s).replace(/[’'`´]/g, '').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
const VER = /\b(remix|mix|edit|extended|radio|live|acoustic|instrumental|vip|sped up|slowed|bootleg|dub|rework|flip|version|club|refix|mashup|intro|outro)\b/i;
function parseTitle(raw) {
  let t = String(raw || ''), explicit = false;
  const vers = [];
  t = t.replace(/[\(\[]([^\)\]]*)[\)\]]/g, (m, inner) => {
    const i = inner.trim();
    if (/^explicit$/i.test(i)) { explicit = true; return ' '; }
    if (/^(feat|ft|with|from)\b/i.test(i) || /remaster/i.test(i) || /^clean$/i.test(i)) return ' ';
    if (VER.test(i)) vers.push(clean(i));
    return ' ';
  });
  t = t.replace(/\s[-–]\s(.+)$/, (m, s) => { if (VER.test(s) && !/remaster/i.test(s)) vers.push(clean(s)); return ' '; });
  t = t.replace(/\s(feat|ft)\.?\s.+$/i, ' ');
  return { base: clean(t), ver: vers.sort().join(' '), explicit };
}
const splitArtists = s => strip(s).split(/\s*(?:,|&|\+|\/|\bx\b|\band\b|\bfeat\.?|\bft\.?|\bwith\b|\bvs\.?)\s*/).map(clean).filter(Boolean);
const overlap = (a, b) => !a.length || !b.length || a.some(x => b.includes(x));
const showTitle = t => String(t || '').replace(/\s*\(explicit\)\s*$/i, '').trim();
function mk(a, t, e, extra) {
  const p = parseTitle(t);
  return Object.assign({ artistText: a || '', title: showTitle(t), artists: splitArtists(a), base: p.base, ver: p.ver, explicit: !!(e || p.explicit) }, extra);
}
const tr = r => mk(r.a, r.t, r.e, { id: r.id || null, p: r.p || '', img: r.img || '' });
function fileItem(r) {
  const name = r.file.replace(/\.[^.]+$/, '');
  const i = name.indexOf(' - ');
  return mk(i > 0 ? name.slice(0, i) : '', i > 0 ? name.slice(i + 3) : name, false, { folder: r.folder, file: r.file, size: r.size || 0 });
}
const cap = s => s.replace(/(^|\s)\p{L}/gu, c => c.toUpperCase());
const verLabel = x => x.ver ? cap(x.ver) : 'Original';
const keyOf = x => x.base + '|' + x.ver + '|' + [...x.artists].sort().join(',');

/* ---------- state ---------- */
const S = {
  lib: LS.get('lib', null), libAt: LS.get('libAt', null), libErr: '',
  charts: LS.get('charts', {}), wish: LS.get('wish', []),
  set: Object.assign({ hide: false, chart: 'world' }, LS.get('set', {})),
  tab: 'chart', q: '', note: '', dres: [], dErr: '', loading: {}
};
const saveSet = () => LS.set('set', S.set);
let LIB = [], OWN = new Map();
function hydrate() {
  LIB = (S.lib || []).map(fileItem);
  OWN = new Map();
  for (const it of LIB) { if (!OWN.has(it.base)) OWN.set(it.base, []); OWN.get(it.base).push(it); }
  const n = S.wish.length;
  S.wish = S.wish.filter(w => status(tr(w), true).s !== 'have');
  if (S.wish.length !== n) LS.set('wish', S.wish);
}
const inWish = t => S.wish.some(w => { const x = tr(w); return (t.id && w.id === t.id) || (x.base === t.base && x.ver === t.ver && overlap(x.artists, t.artists)); });
function status(t, noWish) {
  const c = (OWN.get(t.base) || []).filter(x => overlap(x.artists, t.artists));
  const ex = c.filter(x => x.ver === t.ver);
  if (ex.length) return { s: 'have', folders: [...new Set(ex.map(x => x.folder))], files: ex.length, exp: ex.some(x => x.explicit) };
  if (c.length) return { s: 'other', vers: [...new Set(c.map(verLabel))], folders: [...new Set(c.map(x => x.folder))] };
  if (!noWish && inWish(t)) return { s: 'wish' };
  return { s: 'new' };
}

/* ---------- data loading ---------- */
async function loadLibrary() {
  try {
    const r = await fetch('library.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status === 404 ? 'ยังไม่มีรายชื่อเพลงจาก Mac' : 'โหลดรายชื่อเพลงไม่ได้ (' + r.status + ')');
    const d = await r.json();
    if (!Array.isArray(d.lib)) throw new Error('ไฟล์รายชื่อเพลงผิดรูปแบบ');
    S.lib = d.lib.filter(x => x && typeof x.file === 'string').map(x => ({ folder: String(x.folder || ''), file: x.file, size: +x.size || 0 }));
    S.libAt = d.at || null; S.libErr = '';
    LS.set('lib', S.lib); LS.set('libAt', S.libAt);
  } catch (e) { S.libErr = navigator.onLine === false ? 'ออฟไลน์ ใช้รายชื่อล่าสุดที่เก็บไว้' : e.message; }
  hydrate(); render();
}
async function loadChart(key, force) {
  const c = S.charts[key];
  if (!force && c && Date.now() - c.at < 3 * 3600e3) return;
  if (S.loading[key]) return;
  S.loading[key] = true; if (S.tab === 'chart') render();
  try { S.charts[key] = { at: Date.now(), tracks: await DZ.chart(key) }; LS.set('charts', S.charts); }
  catch (e) { toast('โหลดชาร์ตไม่ได้: ' + e.message, 5000); }
  S.loading[key] = false; if (S.tab === 'chart') render();
}

/* ---------- rendering helpers ---------- */
let REG = [];
const reg = t => (REG.push(t), REG.length - 1);
const hue = s => { let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) % 360; return h; };
const initials = s => (s || '?').replace(/[^\p{L}\p{N} ]/gu, '').trim().split(/\s+/).slice(0, 2).map(w => [...w][0]).join('').toUpperCase() || '♪';
const tidalUrl = t => `https://tidal.com/search?q=${encodeURIComponent((t.artistText.split(',')[0] || '') + ' ' + t.title)}`;
const ICON = {
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>',
  stop: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="7" y="7" width="10" height="10" rx="1.5"/></svg>'
};
function badge(st) {
  if (st.s === 'have') return `<div class="bd have">✓ โหลดแล้ว · ${esc(st.folders.join(', '))}${st.files > 1 ? ` <span class="bd dup">(${st.files} ไฟล์)</span>` : ''}</div>`;
  if (st.s === 'other') return `<div class="bd other">มีเวอร์ชัน ${esc(st.vers.join(', '))} แล้ว · ${esc(st.folders.join(', '))}</div>`;
  if (st.s === 'wish') return `<div class="bd listed">อยู่ในรายการรอโหลด</div>`;
  return '';
}
let playing = null;
const audio = new Audio();
audio.addEventListener('ended', () => { playing = null; syncPlay(); });
function syncPlay() { document.querySelectorAll('[data-act=play]').forEach(b => { const on = REG[+b.dataset.i]?.p === playing; b.innerHTML = on ? ICON.stop : ICON.play; b.classList.toggle('pri', on); }); }
function row(t, rank, opts = {}) {
  const st = opts.st || status(t), i = reg(t);
  const vt = t.ver ? `<span class="tag">${esc(cap(t.ver))}</span>` : '';
  const et = t.explicit ? '<span class="tag">E</span>' : '';
  const tile = t.img ? `<img class="tile" src="${esc(t.img)}" alt="" loading="lazy">` : `<div class="tile" style="background:hsl(${hue(t.artistText + t.title)} 55% 42%)">${esc(initials(t.title))}</div>`;
  let acts = opts.acts;
  if (acts == null) {
    acts = (t.p ? `<button class="ib" data-act="play" data-i="${i}" aria-label="ฟังตัวอย่าง">${t.p === playing ? ICON.stop : ICON.play}</button>` : '')
      + (st.s === 'have' ? `<a class="ib" href="${esc(tidalUrl(t))}" target="_blank" rel="noopener" aria-label="เปิดใน TIDAL">${ICON.out}</a>`
      : st.s === 'wish' ? `<button class="ib" data-act="unwishT" data-i="${i}" aria-label="เอาออกจากรายการรอโหลด">${ICON.check}</button>`
      : `<button class="ib pri" data-act="wish" data-i="${i}" aria-label="จดไว้รอโหลด">${ICON.plus}</button>`);
  }
  return `<div class="row ${st.s}"><span class="rk">${rank ?? ''}</span>${tile}<div><div class="ti">${esc(t.title)}${vt}${et}</div><div class="ar">${esc(t.artistText)}</div>${badge(st)}</div><div class="acts">${acts}</div></div>`;
}
const mb = b => (b / 1048576).toFixed(1) + ' MB';
const ago = ts => { if (!ts) return 'ไม่ทราบ'; const m = Math.round((Date.now() - new Date(ts).getTime()) / 60000); return m < 1 ? 'เมื่อสักครู่' : m < 60 ? m + ' นาทีที่แล้ว' : m < 1440 ? Math.round(m / 60) + ' ชม. ที่แล้ว' : Math.round(m / 1440) + ' วันที่แล้ว'; };

/* ---------- views ---------- */
function vChart() {
  const key = DZ.CHARTS.some(c => c.key === S.set.chart) ? S.set.chart : 'world';
  const meta = DZ.CHARTS.find(c => c.key === key);
  const c = S.charts[key];
  const chips = `<div class="chips">${DZ.CHARTS.map(x => `<button class="chip ${x.key === key ? 'on' : ''}" data-act="chart" data-k="${x.key}">${esc(x.name)}</button>`).join('')}</div>`;
  if (!c) { loadChart(key); return chips + `<div class="empty">กำลังโหลดชาร์ต ${esc(meta.name)}…</div>`; }
  loadChart(key);
  const rows = c.tracks.map((r, i) => { const t = tr(r); return { t, i, st: status(t) }; });
  const n = { new: 0, wish: 0, other: 0, have: 0 };
  rows.forEach(r => n[r.st.s]++);
  const tot = rows.length || 1;
  const shown = S.set.hide ? rows.filter(r => r.st.s !== 'have') : rows;
  const seg = (k, col) => n[k] ? `<span style="width:${n[k] / tot * 100}%;background:${col}"></span>` : '';
  return chips + `<h1>${n.new} เพลงที่ยังไม่มี</h1>
  <p class="sub">จาก ${rows.length} เพลงใน ${esc(meta.name)} · อัปเดต ${ago(c.at)}${S.loading[key] ? ' · กำลังโหลดใหม่…' : ''}</p>
  <div class="meter" aria-hidden="true">${seg('new', 'var(--green)')}${seg('wish', 'var(--amber)')}${seg('other', 'var(--orange)')}${seg('have', 'var(--have)')}</div>
  <div class="legend"><span><i style="background:var(--green)"></i>ยังไม่มี <b>${n.new}</b></span><span><i style="background:var(--amber)"></i>รอโหลด <b>${n.wish}</b></span><span><i style="background:var(--orange)"></i>มีเวอร์ชันอื่น <b>${n.other}</b></span><span><i style="background:var(--have)"></i>โหลดแล้ว <b>${n.have}</b></span></div>
  <label class="toggle"><input type="checkbox" id="hideOwned" ${S.set.hide ? 'checked' : ''}> ซ่อนเพลงที่โหลดแล้ว</label>
  <div class="list">${shown.map(r => row(r.t, r.i + 1, { st: r.st })).join('') || '<div class="empty">มีครบทุกเพลงแล้ว</div>'}</div>
  <p class="demo">ชาร์ตจาก Deezer ใช้อ้างอิงชื่อเพลง · ปุ่ม + จดไว้ในรายการรอโหลด</p>`;
}

const STOP = ['by', 'on', 'tidal', 'listen', 'to', 'the', 'feat', 'ft', 'and', 'check', 'out'];
function localSearch(q) {
  const toks = clean(q).split(' ').filter(w => w && !STOP.includes(w));
  if (!toks.length) return [];
  const scored = LIB.map(x => { const hay = clean(x.artistText + ' ' + x.title + ' ' + x.ver); return { x, sc: toks.filter(w => hay.includes(w)).length / toks.length }; });
  let res = scored.filter(r => r.sc === 1);
  if (!res.length) res = scored.filter(r => r.sc >= .6).sort((a, b) => b.sc - a.sc);
  const seen = new Set();
  return res.map(r => r.x).filter(x => { const k = keyOf(x); return !seen.has(k) && seen.add(k); }).slice(0, 40);
}
function verdict(t, st, extra) {
  const m = { have: ['✓', 'มีแล้ว ไม่ต้องโหลด', 'อยู่ใน ' + (st.folders || []).join(', ')], other: ['≈', 'มีเวอร์ชันอื่นแล้ว', 'มี ' + (st.vers || []).join(', ') + ' · เช็กก่อนโหลด'], wish: ['!', 'จดไว้รอโหลดแล้ว', 'ยังไม่มีไฟล์ในเครื่อง'], new: ['+', 'ยังไม่มี โหลดได้เลย', 'ไม่เจอในเครื่อง'] }[st.s];
  return `<div class="verdict v-${st.s === 'wish' ? 'listed' : st.s}"><div class="big">${m[0]}</div><div><h3>${esc(m[1])}</h3><p>${esc(t.title)} · ${esc(t.artistText)}</p><p style="color:var(--mute)">${esc(m[2])}${extra ? ' · ' + esc(extra) : ''}</p></div></div>`;
}
function resultsHtml() {
  const q = S.q.trim();
  let h = S.note ? `<p class="sub">${esc(S.note)}</p>` : '';
  if (!q) return h + `<div class="empty">พิมพ์ชื่อเพลงหรือศิลปินบางส่วนก็พอ<br>หรือกด แชร์ จากแอพ TIDAL แล้วเลือก DJ Check</div>`;
  const loc = localSearch(q);
  const top = S.dres[0] ? tr(S.dres[0]) : null;
  if (loc.length) h += verdict(loc[0], status(loc[0]), loc.length > 1 ? `เจอ ${loc.length} เพลงในเครื่อง` : '');
  else if (top) h += verdict(top, status(top), 'ผลแรกจากการค้นหา');
  else h += `<div class="verdict v-new"><div class="big">+</div><div><h3>ไม่เจอในเครื่อง</h3><p style="color:var(--mute)">${S.dErr ? esc(S.dErr) : 'กำลังค้นหาชื่อเพลงเต็ม…'}</p></div></div>`;
  if (loc.length) h += `<h2>ในเครื่อง (${loc.length})</h2><div class="list">${loc.map(t => row(t, '', { acts: '' })).join('')}</div>`;
  if (S.dres.length) h += `<h2>ผลค้นหา (Deezer)</h2><div class="list">${S.dres.map(r => row(tr(r), '')).join('')}</div>`;
  return h;
}
function vCheck() { return `<div class="search"><input id="q" type="search" placeholder="ชื่อเพลง / ศิลปิน" value="${esc(S.q)}" autocomplete="off" enterkeyhint="search"></div><div id="res">${resultsHtml()}</div>`; }

function vWait() {
  const w = S.wish.map(tr);
  return `<h1>${w.length} เพลงรอโหลด</h1><p class="sub">พอโหลดลงโฟลเดอร์บน Mac แล้ว เพลงจะหายจากรายการนี้เอง</p>
  ${w.length ? `<div class="list">${w.map((t, j) => row(t, '', { acts: (t.p ? `<button class="ib" data-act="play" data-i="${REG.length}" aria-label="ฟังตัวอย่าง">${ICON.play}</button>` : '') + `<a class="ib" href="${esc(tidalUrl(t))}" target="_blank" rel="noopener" aria-label="ค้นใน TIDAL">${ICON.out}</a><button class="ib" data-act="unwish" data-j="${j}" aria-label="ลบ">${ICON.x}</button>` })).join('')}</div>
  <div class="btns" style="margin:14px 16px"><button class="btn" data-act="copywish">คัดลอกรายชื่อทั้งหมด</button></div>` : '<div class="empty">ยังไม่มีเพลงรอโหลด<br>กด + ที่เพลงในชาร์ตหรือผลค้นหาเพื่อจดไว้</div>'}`;
}

function dupGroups() {
  const g = new Map();
  for (const x of LIB) { const k = keyOf(x); if (!g.has(k)) g.set(k, []); g.get(k).push(x); }
  return [...g.values()].filter(a => a.length > 1).sort((a, b) => b.length - a.length || a[0].title.localeCompare(b[0].title));
}
function vDupes() {
  const fd = dupGroups();
  const extra = fd.reduce((s, a) => s + a.length - 1, 0);
  const waste = fd.reduce((s, a) => s + a.slice(1).reduce((u, x) => u + x.size, 0), 0);
  return `<h1>${fd.length} เพลงมีไฟล์ซ้ำ</h1><p class="sub">ลบไฟล์ที่ซ้ำได้ใน Finder หรือ Serato</p>
  <div class="stats"><div><b>${LIB.length}</b><span>ไฟล์ในเครื่อง</span></div><div><b>${extra}</b><span>ไฟล์ที่ลบได้</span></div><div><b>${waste ? mb(waste) : '–'}</b><span>พื้นที่ที่เสียไป</span></div></div>
  ${fd.map(a => `<div class="grp"><div class="ti">${esc(a[0].title)}${a[0].ver ? `<span class="tag">${esc(cap(a[0].ver))}</span>` : ''}</div><div class="ar">${esc(a[0].artistText)}</div><div class="where">${a.map(x => `<span>${esc(x.folder)} · ${esc(x.file.split('.').pop())}${x.size ? ' · ' + mb(x.size) : ''}</span>`).join('')}</div></div>`).join('') || '<div class="empty">ไม่มีไฟล์ซ้ำ</div>'}`;
}

function vSettings() {
  const folders = {};
  LIB.forEach(x => folders[x.folder] = (folders[x.folder] || 0) + 1);
  return `<h1>คลังเพลง</h1>
  <div class="card"><h3>รายชื่อเพลงจาก Mac</h3>
    <p>${S.lib ? `${LIB.length} เพลง · Mac ส่งมาล่าสุด ${ago(S.libAt)}` : 'ยังไม่มีข้อมูล'}${S.libErr ? ` · <span style="color:var(--orange)">${esc(S.libErr)}</span>` : ''}</p>
    <p>Mac สแกนโฟลเดอร์ 2027 Playlist ทุก 15 นาทีแล้วส่งมาที่นี่เอง ต้องเปิดเครื่องและเสียบไดรฟ์ YIBMUN อยู่</p>
    <button class="btn pri" data-act="reload">โหลดรายชื่อใหม่</button>
  </div>
  ${Object.keys(folders).length ? `<h2>แยกตามโฟลเดอร์</h2><div class="stats">${Object.entries(folders).sort((a, b) => b[1] - a[1]).map(([f, c]) => `<div><b>${c}</b><span>${esc(f)}</span></div>`).join('')}</div>` : ''}
  <p class="demo">ชาร์ต ผลค้นหา และเสียงตัวอย่าง 30 วินาทีมาจาก Deezer (ไม่ต้องล็อกอิน) ใช้อ้างอิงชื่อเพลงเท่านั้น · รายการรอโหลดเก็บในเครื่องนี้</p>`;
}

const VIEWS = { chart: vChart, check: vCheck, wait: vWait, dupes: vDupes, settings: vSettings };
function render() {
  REG = [];
  $('#view').innerHTML = VIEWS[S.tab]();
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
  const badges = { dupes: dupGroups().length, wait: S.wish.length };
  for (const [k, v] of Object.entries(badges)) { const b = document.querySelector(`.tabs [data-tab=${k}]`); b.querySelector('.n')?.remove(); if (v) b.insertAdjacentHTML('beforeend', `<span class="n">${v}</span>`); }
  const bn = $('#banner');
  bn.hidden = !!S.lib || S.tab === 'settings';
  bn.innerHTML = S.libErr ? `<b>${esc(S.libErr)}</b> · ตอนนี้ยังเช็กว่าโหลดแล้วไม่ได้` : 'กำลังโหลดรายชื่อเพลง…';
  $('#syncBtn').textContent = S.lib ? `${LIB.length} เพลง` : 'คลังเพลง';
  syncPlay();
}
function renderRes() { REG = []; const r = $('#res'); if (r) r.innerHTML = resultsHtml(); syncPlay(); }
function go(tab) { S.tab = tab; if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab); render(); window.scrollTo(0, 0); if (tab === 'check') $('#q')?.focus(); }
let tt;
function toast(msg, ms = 3000) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, ms); }

const rawOf = t => ({ id: t.id, a: t.artistText, t: t.title + (t.ver && !t.title.toLowerCase().includes(t.ver) ? ` (${t.ver})` : ''), e: t.explicit, p: t.p, img: t.img });
let qt;
function runSearch() {
  clearTimeout(qt); S.dres = []; S.dErr = '';
  const q = S.q.trim();
  if (q.length < 2) return;
  qt = setTimeout(async () => {
    try { const r = await DZ.search(q.replace(/\b(listen to|on tidal|check out)\b/gi, ' '), 12); if (q === S.q.trim()) { S.dres = r; renderRes(); } }
    catch (e) { if (q === S.q.trim()) { S.dErr = e.message; renderRes(); } }
  }, 400);
}

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const tb = e.target.closest('.tabs button');
  if (tb) { go(tb.dataset.tab); return; }
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const a = el.dataset.act, t = REG[+el.dataset.i], j = +el.dataset.j;
  if (a === 'chart') { S.set.chart = el.dataset.k; saveSet(); render(); }
  else if (a === 'wish') {
    const st = status(t);
    if (st.s === 'have' || st.s === 'other') { toast(st.s === 'have' ? 'มีเพลงนี้แล้ว ไม่ต้องโหลด' : 'มีเวอร์ชันอื่นแล้ว เช็กก่อนนะ'); if (st.s === 'have') return; }
    S.wish.unshift(rawOf(t)); LS.set('wish', S.wish); if (S.tab === 'check') renderRes(); else render(); toast('จดไว้ในรายการรอโหลดแล้ว');
  }
  else if (a === 'unwishT') { const k = keyOf(t); S.wish = S.wish.filter(w => !(w.id && w.id === t.id) && keyOf(tr(w)) !== k); LS.set('wish', S.wish); render(); }
  else if (a === 'unwish') { S.wish.splice(j, 1); LS.set('wish', S.wish); render(); }
  else if (a === 'copywish') {
    const txt = S.wish.map(w => `${w.a} - ${showTitle(w.t)}`).join('\n');
    try { await navigator.clipboard.writeText(txt); toast('คัดลอก ' + S.wish.length + ' เพลงแล้ว'); } catch (err) { toast('คัดลอกไม่ได้'); }
  }
  else if (a === 'play') {
    if (!t?.p) return;
    if (playing === t.p) { audio.pause(); playing = null; }
    else { audio.src = t.p; playing = t.p; audio.play().catch(() => { playing = null; toast('เล่นตัวอย่างไม่ได้'); syncPlay(); }); }
    syncPlay();
  }
  else if (a === 'reload') { toast('กำลังโหลดรายชื่อ…'); await loadLibrary(); toast(S.libErr || `ได้ ${LIB.length} เพลง`); }
});
document.addEventListener('change', e => { if (e.target.id === 'hideOwned') { S.set.hide = e.target.checked; saveSet(); render(); } });
document.addEventListener('input', e => { if (e.target.id !== 'q') return; S.q = e.target.value; S.note = ''; runSearch(); renderRes(); });
$('#syncBtn').addEventListener('click', () => go('settings'));
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (VIEWS[h] && h !== S.tab) go(h); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') loadLibrary(); });

/* ---------- start ---------- */
hydrate();
const p = new URLSearchParams(location.search);
const shared = [p.get('title'), p.get('text'), p.get('url')].filter(Boolean).join(' ');
if (shared) {
  history.replaceState(null, '', location.pathname + '#check');
  S.tab = 'check';
  S.q = shared.replace(/https?:\/\/\S+/g, ' ').replace(/listen to|on tidal|check out|ฟัง/gi, ' ').replace(/\s+/g, ' ').trim();
  if (!S.q) S.note = 'TIDAL ส่งมาแค่ลิงก์ ไม่มีชื่อเพลง พิมพ์ชื่อเพลงสั้นๆ ด้านบนได้เลย';
  runSearch();
} else { const h = location.hash.slice(1); if (VIEWS[h]) S.tab = h; }
render();
loadLibrary();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
window.DJC = { S, status, mk, parseTitle, dupGroups, hydrate, render };
}
