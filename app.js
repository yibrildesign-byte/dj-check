/* DJ Check — app logic. Classic script (no modules) so it also runs from file:// for testing. */
{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem('djc.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('djc.' + k, JSON.stringify(v)); } catch (e) { toast('บันทึกข้อมูลในเครื่องไม่ได้: ' + e.message); } }
};
const DLNAME = '✓ DOWNLOADED';
const AUDIO = /\.(mp3|m4a|flac|wav|aiff?|alac|aac|ogg)$/i;

/* ---------- matching ---------- */
const strip = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
const clean = s => strip(s).replace(/[’'`´]/g, '').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
const VER = /\b(remix|mix|edit|extended|radio|live|acoustic|instrumental|vip|sped up|slowed|bootleg|dub|rework|flip|version|club|refix|mashup|intro|outro|clean)\b/i;
function parseTitle(raw) {
  let t = String(raw || ''), explicit = false;
  const vers = [];
  t = t.replace(/[\(\[]([^\)\]]*)[\)\]]/g, (m, inner) => {
    const i = inner.trim();
    if (/^explicit$/i.test(i)) { explicit = true; return ' '; }
    if (/^(feat|ft|with|from)\b/i.test(i) || /remaster/i.test(i)) return ' ';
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
const tr = r => mk(r.a, r.t, r.e, { id: r.id || null });
function fileItem(r) {
  const name = r.file.replace(/\.[^.]+$/, '');
  const i = name.indexOf(' - ');
  return mk(i > 0 ? name.slice(0, i) : '', i > 0 ? name.slice(i + 3) : name, false, { folder: r.folder, file: r.file, size: r.size || 0, k: r.folder + '/' + r.file });
}
const cap = s => s.replace(/\b\p{L}/gu, c => c.toUpperCase());
const verLabel = x => x.ver ? cap(x.ver) : (x.explicit ? 'Explicit' : 'Original');

/* ---------- sample data (shown until TIDAL / folder are set up) ---------- */
const DEMO = {
  lib: [
    ['PopWarm', 'Miley Cyrus - Flowers.mp3', 8.1], ['Dance', 'Miley Cyrus - Flowers.mp3', 8.1],
    ['PopWarm', "The Weeknd - Can't Feel My Face.m4a", 9.4], ['Dance', 'Dua Lipa - Houdini (Extended Mix).mp3', 12.3],
    ['PopWarm', 'ROSÉ, Bruno Mars - APT..mp3', 7.2], ['Latin Pop', 'Daddy Yankee, Snow - Con Calma.mp3', 8.5],
    ['Build', 'Daddy Yankee, Snow - Con Calma.mp3', 8.5], ['HipHop Warm', 'Kendrick Lamar - Not Like Us(Explicit).mp3', 7.0],
    ['Build', 'Calvin Harris, Dua Lipa - One Kiss.mp3', 8.8], ['Dance', 'David Guetta, Sia - Titanium (feat. Sia).mp3', 9.6],
    ['Latin Pop', 'J Balvin, Bad Bunny - LA CANCIÓN.mp3', 9.2], ['HipHop Warm', 'Chris Brown, Lil Wayne, Tyga - Loyal (feat. Lil Wayne & Tyga)(Explicit).mp3', 10.1]
  ].map(([folder, file, mb]) => ({ folder, file, size: mb * 1048576 })),
  pls: [
    { id: 'd1', name: 'Pop Warm', tracks: [['Miley Cyrus', 'Flowers'], ["The Weeknd", "Can't Feel My Face"], ['ROSÉ, Bruno Mars', 'APT.'], ['Lady Gaga, Bruno Mars', 'Die With A Smile']] },
    { id: 'd2', name: 'Hiphop Warm', tracks: [['Kendrick Lamar, SZA', 'luther', 1], ['Kendrick Lamar', 'Not Like Us', 1], ['Chris Brown, Lil Wayne, Tyga', 'Loyal (feat. Lil Wayne & Tyga)', 1]] },
    { id: 'd3', name: 'Dance', tracks: [['Dua Lipa', 'Houdini (Extended Mix)'], ['Shakira, Burna Boy', 'Dai Dai'], ['Miley Cyrus', 'Flowers']] },
    { id: 'd4', name: 'REGETRON WARM', tracks: [['Daddy Yankee, Snow', 'Con Calma'], ['J Balvin, Bad Bunny', 'LA CANCIÓN'], ['Shakira, Burna Boy', 'Dai Dai']] }
  ].map(p => ({ id: p.id, name: p.name, tracks: p.tracks.map(([a, t, e]) => ({ a, t, e: !!e })) })),
  charts: [
    { name: 'Global Top 50', tracks: [['Lady Gaga, Bruno Mars', 'Die With A Smile'], ['ROSÉ, Bruno Mars', 'APT.'], ['Sabrina Carpenter', 'Espresso'], ['Kendrick Lamar, SZA', 'luther', 1], ['Dua Lipa', 'Houdini'], ['Miley Cyrus', 'Flowers'], ['Benson Boone', 'Beautiful Things'], ['Bad Bunny', 'DtMF'], ['Shakira, Burna Boy', 'Dai Dai'], ["The Weeknd", "Can't Feel My Face"], ['Tate McRae', 'Sports car'], ['Kendrick Lamar', 'Not Like Us', 1]] },
    { name: 'Dance', tracks: [['Calvin Harris, Dua Lipa', 'One Kiss'], ['Fred again..', 'Delilah (pull me out of this)'], ['David Guetta, Sia', 'Titanium (feat. Sia)'], ['Peggy Gou', '(It Goes Like) Nanana'], ['Charli xcx', '360', 1], ['Dua Lipa', 'Houdini (Extended Mix)']] }
  ].map(c => ({ name: c.name, tracks: c.tracks.map(([a, t, e]) => ({ a, t, e: !!e })) }))
};

/* ---------- state ---------- */
const S = {
  lib: LS.get('lib', null), libAt: LS.get('libAt', null), dl: LS.get('dl', []), dlId: LS.get('dlId', null),
  playlists: LS.get('pls', null), pullAt: LS.get('pullAt', null), charts: LS.get('charts', []), chartTracks: LS.get('chartTracks', {}),
  map: LS.get('map', {}), unmatched: LS.get('unmatched', []), wish: LS.get('wish', []), demoPls: LS.get('demoPls', null),
  set: Object.assign({ clientId: '', country: 'TH', hide: false, chart: 0 }, LS.get('set', {})),
  tab: 'chart', q: '', share: null, tres: [], busy: false
};
const saveSet = () => LS.set('set', S.set);
let LIB = [], DL = [], PLS = [], OWN = new Map(), INPL = new Map(), demoLib = false, demoPls = false;

function hydrate() {
  demoLib = !S.lib && !S.dl.length && !T.authed();
  demoPls = !S.playlists && !T.authed();
  LIB = (S.lib || (demoLib ? DEMO.lib : [])).map(fileItem);
  DL = S.dl.map(tr);
  const pls = S.playlists || (demoPls ? (S.demoPls || DEMO.pls) : []);
  PLS = pls.map(p => ({ id: p.id, name: p.name, tracks: p.tracks.map(tr) }));
  OWN = new Map(); INPL = new Map();
  const add = (m, key, v) => { if (!m.has(key)) m.set(key, []); m.get(key).push(v); };
  for (const it of LIB) add(OWN, it.base, it);
  for (const it of DL) add(OWN, it.base, it);
  for (const p of PLS) for (const t of p.tracks) add(INPL, t.base, { t, p: p.name });
  const before = S.wish.length;
  S.wish = S.wish.filter(w => status(tr(w)).s !== 'have');
  if (S.wish.length !== before) LS.set('wish', S.wish);
}

function status(t) {
  const c = (OWN.get(t.base) || []).filter(x => overlap(x.artists, t.artists));
  const ex = c.filter(x => (t.id && x.id === t.id) || (x.ver === t.ver && x.explicit === t.explicit));
  const pls = [...new Set((INPL.get(t.base) || []).filter(x => overlap(x.t.artists, t.artists) && x.t.ver === t.ver).map(x => x.p))];
  if (ex.length) {
    let f = [...new Set(ex.map(x => x.folder).filter(Boolean))];
    if (!f.length) f = ['ในเครื่อง'];
    return { s: 'have', folders: f, files: ex.filter(x => x.folder).length, pls };
  }
  if (c.length) return { s: 'other', vers: [...new Set(c.map(verLabel))], folders: [...new Set(c.map(x => x.folder).filter(Boolean))], pls };
  if (pls.length) return { s: 'listed', pls };
  return { s: 'new', pls };
}

function chartList() {
  const real = S.charts.map(c => ({ name: c.name, id: c.id, tracks: (S.chartTracks[c.id] || []).map(tr) }));
  return real.length ? real : DEMO.charts.map(c => ({ name: c.name, demo: true, tracks: c.tracks.map(tr) }));
}

/* ---------- rendering helpers ---------- */
let REG = [];
const reg = t => (REG.push(t), REG.length - 1);
const hue = s => { let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) % 360; return h; };
const initials = s => (s || '?').replace(/[^\p{L}\p{N} ]/gu, '').trim().split(/\s+/).slice(0, 2).map(w => [...w][0]).join('').toUpperCase() || '♪';
const tidalUrl = t => t.id ? `https://tidal.com/browse/track/${encodeURIComponent(t.id)}` : `https://tidal.com/search?q=${encodeURIComponent((t.artistText.split(',')[0] || '') + ' ' + t.title)}`;
const ICON = {
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>'
};
function badge(st) {
  if (st.s === 'have') return `<div class="bd have">✓ โหลดแล้ว · ${esc(st.folders.join(', '))}${st.files > 1 ? ` <span class="bd dup">(${st.files} ไฟล์)</span>` : ''}</div>`;
  if (st.s === 'other') return `<div class="bd other">มีเวอร์ชัน ${esc(st.vers.join(', '))} แล้ว${st.folders.length ? ' · ' + esc(st.folders.join(', ')) : ''}</div>`;
  if (st.s === 'listed') return `<div class="bd listed">อยู่ใน ${esc(st.pls.join(', '))} · ยังไม่โหลด</div>`;
  return '';
}
function row(t, rank, opts = {}) {
  const st = opts.st || status(t), i = reg(t);
  const vt = t.ver ? `<span class="tag">${esc(cap(t.ver))}</span>` : '';
  const et = t.explicit ? '<span class="tag">E</span>' : '';
  const acts = opts.acts ?? `<button class="ib pri" data-act="add" data-i="${i}" aria-label="เพิ่มลงเพลลิส">${ICON.plus}</button><a class="ib" href="${esc(tidalUrl(t))}" target="_blank" rel="noopener" aria-label="เปิดใน TIDAL">${ICON.out}</a>`;
  return `<div class="row ${st.s}"><span class="rk">${rank ?? ''}</span><div class="tile" style="background:hsl(${hue(t.artistText + t.title)} 55% 42%)">${esc(initials(t.title))}</div><div><div class="ti">${esc(t.title)}${vt}${et}</div><div class="ar">${esc(t.artistText)}</div>${badge(st)}</div><div class="acts">${acts}</div></div>`;
}
const mb = b => (b / 1048576).toFixed(b > 1e9 ? 0 : 1) + ' MB';
const ago = ts => { if (!ts) return 'ยังไม่เคย'; const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'เมื่อสักครู่' : m < 60 ? m + ' นาทีที่แล้ว' : m < 1440 ? Math.round(m / 60) + ' ชม. ที่แล้ว' : Math.round(m / 1440) + ' วันที่แล้ว'; };

/* ---------- views ---------- */
function vChart() {
  const charts = chartList();
  const ci = Math.min(S.set.chart || 0, charts.length - 1), c = charts[ci];
  const rows = c.tracks.map((t, i) => ({ t, i, st: status(t) }));
  const n = { new: 0, listed: 0, other: 0, have: 0 };
  rows.forEach(r => n[r.st.s]++);
  const tot = rows.length || 1;
  const shown = S.set.hide ? rows.filter(r => r.st.s !== 'have') : rows;
  const seg = (k, col) => n[k] ? `<span style="width:${n[k] / tot * 100}%;background:${col}" title="${k}"></span>` : '';
  return `<div class="chips">${charts.map((x, j) => `<button class="chip ${j === ci ? 'on' : ''}" data-act="chart" data-j="${j}">${esc(x.name)}</button>`).join('')}</div>
  <h1>${n.new} เพลงที่ยังไม่มี</h1>
  <p class="sub">จาก ${rows.length} เพลงใน ${esc(c.name)}${c.demo ? ' (ตัวอย่าง)' : ''}</p>
  <div class="meter" aria-hidden="true">${seg('new', 'var(--green)')}${seg('listed', 'var(--amber)')}${seg('other', 'var(--orange)')}${seg('have', 'var(--have)')}</div>
  <div class="legend"><span><i style="background:var(--green)"></i>ยังไม่มี <b>${n.new}</b></span><span><i style="background:var(--amber)"></i>อยู่ในเพลลิส ยังไม่โหลด <b>${n.listed}</b></span><span><i style="background:var(--orange)"></i>มีเวอร์ชันอื่น <b>${n.other}</b></span><span><i style="background:var(--have)"></i>โหลดแล้ว <b>${n.have}</b></span></div>
  <label class="toggle"><input type="checkbox" id="hideOwned" ${S.set.hide ? 'checked' : ''}> ซ่อนเพลงที่โหลดแล้ว</label>
  <div class="list">${shown.map(r => row(r.t, r.i + 1, { st: r.st })).join('') || '<div class="empty">โหลดครบทุกเพลงแล้ว</div>'}</div>
  ${c.demo ? '<p class="demo">ชาร์ตนี้เป็นข้อมูลตัวอย่าง ใส่ลิงก์ชาร์ตจริงได้ที่ ตั้งค่า</p>' : ''}`;
}

function localSearch(q) {
  const toks = clean(q).split(' ').filter(w => w && !['by', 'on', 'tidal', 'listen', 'to', 'the', 'feat', 'ft'].includes(w));
  if (!toks.length) return [];
  const pool = [...LIB, ...DL.filter(d => !LIB.some(l => l.base === d.base && overlap(l.artists, d.artists)))];
  const scored = pool.map(x => { const hay = clean(x.artistText + ' ' + x.title); const hit = toks.filter(w => hay.includes(w)).length; return { x, sc: hit / toks.length }; });
  let res = scored.filter(r => r.sc === 1);
  if (!res.length) res = scored.filter(r => r.sc >= .6).sort((a, b) => b.sc - a.sc);
  const seen = new Set();
  return res.map(r => r.x).filter(x => { const k = x.base + '|' + x.ver + '|' + x.explicit + '|' + [...x.artists].sort().join(','); return !seen.has(k) && seen.add(k); }).slice(0, 40);
}
function verdict(t, st, src) {
  const m = { have: ['✓', 'มีแล้ว ไม่ต้องโหลด', 'อยู่ใน ' + (st.folders || []).join(', ')], other: ['≈', 'มีเวอร์ชันอื่นแล้ว', 'มี ' + (st.vers || []).join(', ') + ' · เช็กก่อนโหลด'], listed: ['!', 'อยู่ในเพลลิสแล้ว แต่ยังไม่โหลด', 'อยู่ใน ' + (st.pls || []).join(', ')], new: ['+', 'ยังไม่มี โหลดได้เลย', 'ไม่มีทั้งในเครื่องและในเพลลิส'] }[st.s];
  return `<div class="verdict v-${st.s}"><div class="big">${m[0]}</div><div><h3>${esc(m[1])}</h3><p>${esc(t.title)} · ${esc(t.artistText)}</p><p style="color:var(--mute)">${esc(m[2])}${src ? ' · ' + esc(src) : ''}</p></div></div>`;
}
function resultsHtml() {
  const q = S.q.trim();
  let h = '';
  if (S.share && S.share.track) h += verdict(S.share.track, status(S.share.track), 'จากการแชร์');
  if (!q) return h + (h ? '' : `<div class="empty">พิมพ์ชื่อเพลงหรือศิลปินบางส่วนก็พอ<br>หรือกด แชร์ จากแอพ TIDAL แล้วเลือก DJ Check</div>`);
  const loc = localSearch(q);
  if (!S.share?.track) {
    if (loc.length) { const t = loc[0]; h += verdict(t, status(t), loc.length > 1 ? `เจอ ${loc.length} รายการในเครื่อง` : ''); }
    else if (!S.tres.length) h += `<div class="verdict v-new"><div class="big">+</div><div><h3>ไม่เจอในเครื่อง</h3><p style="color:var(--mute)">ลองพิมพ์คำอื่น หรือเชื่อม TIDAL เพื่อค้นหาจากแคตตาล็อก</p></div></div>`;
  }
  if (loc.length) h += `<h2>ในเครื่อง (${loc.length})</h2><div class="list">${loc.map(t => row(t, '', { acts: '' })).join('')}</div>`;
  if (S.tres.length) h += `<h2>จาก TIDAL</h2><div class="list">${S.tres.map(t => row(t, '')).join('')}</div>`;
  else if (T.authed() && q.length > 1) h += `<p class="sub" style="margin-top:12px">กำลังค้นใน TIDAL…</p>`;
  return h;
}
function vCheck() {
  return `<div class="search"><input id="q" type="search" placeholder="ชื่อเพลง / ศิลปิน" value="${esc(S.q)}" autocomplete="off" enterkeyhint="search"></div><div id="res">${resultsHtml()}</div>`;
}

function vWait() {
  const seen = new Map();
  for (const p of PLS) for (const t of p.tracks) {
    const st = status(t);
    if (st.s === 'have') continue;
    const key = t.base + '|' + t.ver + '|' + t.explicit + '|' + t.artists[0];
    if (!seen.has(key)) seen.set(key, { t, st });
  }
  const items = [...seen.values()];
  const wish = S.wish.map(tr);
  return `<h1>${items.length + wish.length} เพลงรอโหลด</h1><p class="sub">อยู่ในเพลลิส TIDAL แล้ว แต่ยังไม่มีไฟล์ในเครื่อง${demoPls ? ' (ตัวอย่าง)' : ''}</p>
  ${wish.length ? `<h2>จดไว้ในแอพ</h2><div class="list">${wish.map((t, j) => row(t, '', { acts: `<a class="ib" href="${esc(tidalUrl(t))}" target="_blank" rel="noopener" aria-label="เปิดใน TIDAL">${ICON.out}</a><button class="ib" data-act="unwish" data-j="${j}" aria-label="ลบ">${ICON.x}</button>` })).join('')}</div>` : ''}
  ${items.length ? `<h2>จากเพลลิส</h2><div class="list">${items.map(r => row(r.t, '', { st: r.st, acts: `<a class="ib" href="${esc(tidalUrl(r.t))}" target="_blank" rel="noopener" aria-label="เปิดใน TIDAL">${ICON.out}</a>` })).join('')}</div>` : '<div class="empty">ไม่มีเพลงค้างโหลด</div>'}`;
}

function dupGroups() {
  const g = new Map();
  for (const x of LIB) {
    const key = x.base + '|' + x.ver + '|' + x.explicit + '|' + [...x.artists].sort().join(',');
    if (!g.has(key)) g.set(key, []);
    g.get(key).push(x);
  }
  return [...g.values()].filter(a => a.length > 1).sort((a, b) => b.length - a.length || a[0].title.localeCompare(b[0].title));
}
function plDupes() {
  const g = new Map();
  for (const p of PLS) for (const t of p.tracks) {
    const key = t.id || (t.base + '|' + t.ver + '|' + t.explicit + '|' + [...t.artists].sort().join(','));
    if (!g.has(key)) g.set(key, { t, pls: [] });
    if (!g.get(key).pls.includes(p.name)) g.get(key).pls.push(p.name);
  }
  return [...g.values()].filter(x => x.pls.length > 1);
}
function vDupes() {
  const fd = dupGroups(), pd = plDupes();
  const waste = fd.reduce((s, a) => s + a.slice(1).reduce((u, x) => u + x.size, 0), 0);
  return `<h1>${fd.length} เพลงมีไฟล์ซ้ำ</h1><p class="sub">${demoLib ? 'ข้อมูลตัวอย่าง · ' : ''}ลบไฟล์ที่ซ้ำได้ใน Finder หรือ Serato</p>
  <div class="stats"><div><b>${LIB.length}</b><span>ไฟล์ในเครื่อง</span></div><div><b>${fd.reduce((s, a) => s + a.length - 1, 0)}</b><span>ไฟล์ที่ลบได้</span></div><div><b>${waste ? mb(waste) : '–'}</b><span>พื้นที่ที่เสียไป</span></div><div><b>${pd.length}</b><span>เพลงซ้ำในเพลลิส</span></div></div>
  <h2>ไฟล์ซ้ำในเครื่อง</h2>
  ${fd.map(a => `<div class="grp"><div class="ti">${esc(a[0].title)}${a[0].explicit ? '<span class="tag">E</span>' : ''}</div><div class="ar">${esc(a[0].artistText)}</div><div class="where">${a.map(x => `<span>${esc(x.folder)}${x.size ? ' · ' + mb(x.size) : ''}</span>`).join('')}</div></div>`).join('') || '<div class="empty">ไม่มีไฟล์ซ้ำ</div>'}
  <h2>เพลงเดียวกันอยู่หลายเพลลิส</h2>
  ${pd.map(x => `<div class="grp"><div class="ti">${esc(x.t.title)}</div><div class="ar">${esc(x.t.artistText)}</div><div class="where">${x.pls.map(p => `<span>${esc(p)}</span>`).join('')}</div></div>`).join('') || '<div class="empty">ไม่มีเพลงซ้ำในเพลลิส</div>'}`;
}

function vSettings() {
  const authed = T.authed(), canPick = 'showDirectoryPicker' in window;
  return `<h1>ตั้งค่า</h1>
  <div class="card"><h3>1. เชื่อม TIDAL</h3>
    ${authed ? `<p>เชื่อมแล้ว · ดึงข้อมูลล่าสุด ${ago(S.pullAt)} · ${PLS.length} เพลลิส · โหลดแล้ว ${DL.length} เพลงในเพลลิส ${esc(DLNAME)}</p>
      <div class="btns"><button class="btn pri" data-act="pull">ดึงเพลลิสและชาร์ตใหม่</button><button class="btn" data-act="logout">ออกจากระบบ</button></div>`
    : `<p>ใส่ Client ID จาก developer.tidal.com และเพิ่ม Redirect URI นี้ในหน้าแอพของ TIDAL</p>
      <div class="code" id="ruri">${esc(T.redirectUri())}</div>
      <div class="field" style="margin-top:10px"><label for="cid">Client ID</label><input id="cid" value="${esc(S.set.clientId)}" autocomplete="off"></div>
      <div class="field"><label for="ctry">ประเทศ</label><input id="ctry" value="${esc(S.set.country)}" maxlength="2" style="max-width:6em;text-transform:uppercase"></div>
      <div class="btns"><button class="btn pri" data-act="login">เข้าสู่ระบบ TIDAL</button><button class="btn" data-act="copyuri">คัดลอก Redirect URI</button></div>`}
  </div>
  <div class="card"><h3>2. โฟลเดอร์เพลงในเครื่อง (ทำบน Mac)</h3>
    <p>${S.lib ? `สแกนแล้ว ${S.lib.length} ไฟล์ · ${ago(S.libAt)}` : 'เปิดแอพนี้ใน Chrome บน Mac แล้วเลือกโฟลเดอร์ 2027 Playlist'}</p>
    <div class="btns"><button class="btn pri" data-act="scan">${S.lib ? 'สแกนอีกครั้ง' : 'เลือกโฟลเดอร์'}</button>${S.lib && canPick ? '<button class="btn" data-act="pick">เปลี่ยนโฟลเดอร์</button>' : ''}</div>
  </div>
  <div class="card"><h3>3. ส่งรายการที่โหลดแล้วขึ้น TIDAL</h3>
    <p>จับคู่ไฟล์ในเครื่องกับเพลงใน TIDAL แล้วใส่เพลลิส ${esc(DLNAME)} มือถือจะเห็นสถานะเดียวกัน${S.unmatched.length ? ` · จับคู่ไม่ได้ ${S.unmatched.length} ไฟล์` : ''}</p>
    <div class="prog" id="prog" hidden><span></span></div><p id="progt" hidden></p>
    <div class="btns"><button class="btn pri" data-act="syncup" ${authed && S.lib ? '' : 'disabled'}>ซิงก์ขึ้น TIDAL</button>${S.unmatched.length ? '<button class="btn" data-act="unm">ดูไฟล์ที่จับคู่ไม่ได้</button>' : ''}</div>
    ${!authed || !S.lib ? '<p style="margin-top:8px">ต้องทำข้อ 1 และ 2 ก่อน</p>' : ''}
  </div>
  <div class="card"><h3>ชาร์ต</h3><p>เปิดเพลลิสชาร์ตในแอพ TIDAL เช่น Top 100 Global, Thailand หรือแนวเพลงที่เปิด แล้วกด แชร์ → คัดลอกลิงก์ มาวางที่นี่</p>
    ${S.charts.map((c, j) => `<div class="pl" style="border-top:0;padding:4px 0"><div style="flex:1"><b>${esc(c.name)}</b><small>${(S.chartTracks[c.id] || []).length} เพลง</small></div><button class="ib" data-act="delchart" data-j="${j}" aria-label="ลบชาร์ต">${ICON.x}</button></div>`).join('')}
    <div class="field"><label for="chName">ชื่อที่จะแสดง</label><input id="chName" placeholder="Global"></div>
    <div class="field"><label for="chUrl">ลิงก์เพลลิส</label><input id="chUrl" placeholder="https://tidal.com/playlist/…" inputmode="url"></div>
    <button class="btn" data-act="addchart">เพิ่มชาร์ต</button>
  </div>
  <div class="card"><h3>สำรองข้อมูล</h3><p>ส่งรายชื่อไฟล์จาก Mac ไปมือถือโดยไม่ใช้ TIDAL ก็ได้ (ไฟล์ .json)</p>
    <div class="btns"><button class="btn" data-act="export" ${S.lib ? '' : 'disabled'}>Export รายชื่อไฟล์</button><button class="btn" data-act="import">Import</button></div>
  </div>
  <p class="demo">ข้อมูลทั้งหมดเก็บในเครื่องนี้เท่านั้น ยกเว้นเพลลิส ${esc(DLNAME)} ที่เก็บในบัญชี TIDAL ของคุณ</p>`;
}

const VIEWS = { chart: vChart, check: vCheck, wait: vWait, dupes: vDupes, settings: vSettings };
function render() {
  REG = [];
  $('#view').innerHTML = VIEWS[S.tab]();
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
  const dn = dupGroups().length, wb = document.querySelector('.tabs [data-tab=dupes]');
  wb.querySelector('.n')?.remove();
  if (dn) wb.insertAdjacentHTML('beforeend', `<span class="n">${dn}</span>`);
  const parts = [];
  if (demoLib) parts.push('ไฟล์ในเครื่อง');
  if (demoPls) parts.push('เพลลิส');
  if (chartList()[0]?.demo) parts.push('ชาร์ต');
  const bn = $('#banner');
  bn.hidden = !parts.length || S.tab === 'settings';
  bn.innerHTML = `ตอนนี้ <b>${parts.join(', ')}</b> เป็นข้อมูลตัวอย่าง · ตั้งค่าของจริงได้ที่แท็บ ตั้งค่า`;
  $('#syncBtn').textContent = S.busy ? 'กำลังอัปเดต…' : (T.authed() ? 'อัปเดต' : 'เชื่อม TIDAL');
  if (S.tab === 'check') { const q = $('#q'); if (q && !S.share) q.focus(); }
}
function renderRes() { REG = []; const r = $('#res'); if (r) r.innerHTML = resultsHtml(); }
function go(tab) { S.tab = tab; if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab); render(); window.scrollTo(0, 0); }

let tt;
function toast(msg, ms = 3200) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, ms); }

/* ---------- add-to-playlist sheet ---------- */
function openSheet(html) { const s = $('#sheet'); s.querySelector('.sheet-card').innerHTML = html; s.hidden = false; }
function closeSheet() { $('#sheet').hidden = true; }
function openAdd(t) {
  const st = status(t);
  const warn = st.s === 'have' ? `<div class="warn have">✓ โหลดแล้ว อยู่ใน ${esc(st.folders.join(', '))} ไม่ต้องโหลดซ้ำ</div>`
    : st.s === 'other' ? `<div class="warn other">มีเวอร์ชัน ${esc(st.vers.join(', '))} อยู่แล้ว</div>`
    : st.s === 'listed' ? `<div class="warn listed">อยู่ใน ${esc(st.pls.join(', '))} แล้ว แต่ยังไม่ได้โหลด</div>` : '';
  const i = reg(t);
  openSheet(`<h3>${esc(t.title)}</h3><p class="sub" style="margin-bottom:4px">${esc(t.artistText)}</p>${warn}
    ${PLS.map((p, j) => { const inIt = p.tracks.some(x => (t.id && x.id === t.id) || (x.base === t.base && x.ver === t.ver && x.explicit === t.explicit && overlap(x.artists, t.artists)));
      return `<button class="pl" data-act="addto" data-i="${i}" data-j="${j}" ${inIt ? 'disabled' : ''}><div style="flex:1"><b>${esc(p.name)}</b><small>${inIt ? 'มีเพลงนี้อยู่แล้ว' : p.tracks.length + ' เพลง'}</small></div>${inIt ? '✓' : ICON.plus.replace('<svg', '<svg width="20" height="20"')}</button>`; }).join('')}
    <button class="pl" data-act="wish" data-i="${i}" ${S.wish.some(w => w.a === t.artistText && w.t === t.title) ? 'disabled' : ''}><div style="flex:1"><b>จดไว้ในแอพ (รอโหลด)</b><small>ไม่แตะเพลลิส TIDAL</small></div></button>
    <button class="pl" data-act="close" style="justify-content:center;color:var(--mute)">ปิด</button>`);
}
const rawOf = t => ({ id: t.id, a: t.artistText, t: t.title + (t.explicit ? '(Explicit)' : ''), e: t.explicit });
async function addTo(t, j) {
  const p = PLS[j];
  try {
    if (demoPls) {
      const pls = S.demoPls || JSON.parse(JSON.stringify(DEMO.pls));
      pls.find(x => x.id === p.id).tracks.push(rawOf(t));
      S.demoPls = pls; LS.set('demoPls', pls);
    } else {
      if (!t.id) throw new Error('เพลงนี้ไม่มีรหัส TIDAL ให้ค้นหาจากแท็บ เช็กเพลง');
      await T.addTracks(p.id, [t.id]);
      const sp = S.playlists.find(x => x.id === p.id); sp.tracks.push(rawOf(t)); LS.set('pls', S.playlists);
    }
    hydrate(); closeSheet(); render(); toast(`เพิ่ม ${t.title} ลง ${p.name} แล้ว`);
  } catch (e) { toast('เพิ่มไม่ได้: ' + e.message, 6000); }
}

/* ---------- folder scan (Mac, Chrome) ---------- */
const IDB = {
  db: null,
  open() { return this.db || (this.db = new Promise((ok, no) => { const r = indexedDB.open('djc', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); })); },
  async get(k) { const db = await this.open(); return new Promise(ok => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); }); },
  async set(k, v) { const db = await this.open(); return new Promise(ok => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = ok; tx.onerror = ok; }); }
};
async function walk(dir, top, out) {
  for await (const [name, h] of dir.entries()) {
    if (name.startsWith('.') || name.startsWith('_')) continue;
    if (h.kind === 'directory') await walk(h, top || name, out);
    else if (AUDIO.test(name)) { const f = await h.getFile(); out.push({ folder: top || '(ไม่มีโฟลเดอร์)', file: name, size: f.size }); }
  }
  return out;
}
function setLib(list) {
  S.lib = list.sort((a, b) => a.folder.localeCompare(b.folder) || a.file.localeCompare(b.file)); S.libAt = Date.now();
  LS.set('lib', S.lib); LS.set('libAt', S.libAt);
  const keys = new Set(S.lib.map(r => r.folder + '/' + r.file));
  S.unmatched = S.unmatched.filter(k => keys.has(k)); LS.set('unmatched', S.unmatched);
  hydrate(); render(); toast(`สแกนแล้ว ${S.lib.length} ไฟล์ เจอไฟล์ซ้ำ ${dupGroups().length} เพลง`);
}
async function scan(forcePick) {
  if (!('showDirectoryPicker' in window)) { $('#dirInput').click(); return; }
  try {
    let h = forcePick ? null : await IDB.get('dir');
    if (h && (await h.queryPermission({ mode: 'read' })) !== 'granted' && (await h.requestPermission({ mode: 'read' })) !== 'granted') h = null;
    if (!h) { h = await window.showDirectoryPicker({ id: 'djmusic', mode: 'read' }); await IDB.set('dir', h); }
    toast('กำลังสแกน ' + h.name + '…', 20000);
    setLib(await walk(h, '', []));
  } catch (e) { if (e.name !== 'AbortError') toast('สแกนไม่ได้: ' + e.message, 6000); }
}
$('#dirInput').addEventListener('change', e => {
  const out = [];
  for (const f of e.target.files) {
    if (!AUDIO.test(f.name) || f.name.startsWith('.')) continue;
    const parts = (f.webkitRelativePath || f.name).split('/');
    if (parts.some(p => p.startsWith('_'))) continue;
    out.push({ folder: parts.length > 2 ? parts[1] : '(ไม่มีโฟลเดอร์)', file: f.name, size: f.size });
  }
  e.target.value = '';
  if (out.length) setLib(out); else toast('ไม่เจอไฟล์เพลงในโฟลเดอร์นี้');
});

/* ---------- TIDAL sync ---------- */
function best(item, cands) {
  const ok = cands.filter(c => c.base === item.base && overlap(c.artists, item.artists));
  return ok.find(c => c.ver === item.ver && c.explicit === item.explicit) || ok.find(c => c.ver === item.ver) || null;
}
function progress(done, total, text) {
  const p = $('#prog'), t = $('#progt');
  if (!p) return;
  p.hidden = t.hidden = false; p.firstElementChild.style.width = (total ? done / total * 100 : 0) + '%'; t.textContent = text;
}
async function ensureDlPlaylist() {
  if (S.dlId) return S.dlId;
  const mine = await T.myPlaylists();
  const f = mine.find(p => p.name === DLNAME);
  S.dlId = f ? f.id : await T.createPlaylist(DLNAME, 'สร้างโดย DJ Check: เพลงที่โหลดลงเครื่องแล้ว');
  LS.set('dlId', S.dlId);
  return S.dlId;
}
async function syncUp() {
  if (S.busy) return;
  S.busy = true; render();
  try {
    const todo = LIB.filter(x => !S.map[x.k]);
    const unm = new Set(S.unmatched.filter(k => !todo.some(x => x.k === k) && !S.map[k]));
    let n = 0;
    for (const x of todo) {
      progress(n, todo.length, `จับคู่ ${n + 1}/${todo.length}: ${x.title}`);
      const q = ((x.artists[0] || '') + ' ' + x.title.replace(/\(feat[^)]*\)/i, '')).trim();
      const hit = best(x, (await T.search(q, 8)).map(tr));
      if (hit) S.map[x.k] = hit.id; else unm.add(x.k);
      if (++n % 10 === 0) LS.set('map', S.map);
    }
    LS.set('map', S.map); S.unmatched = [...unm]; LS.set('unmatched', S.unmatched);
    progress(1, 1, 'กำลังอัปเดตเพลลิส ' + DLNAME + '…');
    const pid = await ensureDlPlaylist();
    const have = new Set((await T.playlistTracks(pid)).map(r => r.id));
    const add = [...new Set(LIB.map(x => S.map[x.k]).filter(id => id && !have.has(id)))];
    await T.addTracks(pid, add);
    S.dl = await T.playlistTracks(pid); LS.set('dl', S.dl);
    hydrate();
    toast(`ซิงก์เสร็จ เพิ่ม ${add.length} เพลง · จับคู่ไม่ได้ ${S.unmatched.length} ไฟล์`, 6000);
  } catch (e) { toast('ซิงก์ไม่สำเร็จ: ' + e.message, 8000); }
  S.busy = false; render();
}
async function pull() {
  if (S.busy) return;
  if (!T.authed()) { go('settings'); return; }
  S.busy = true; render();
  try {
    const mine = await T.myPlaylists();
    const pls = [];
    let i = 0;
    for (const p of mine) {
      toast(`กำลังโหลดเพลลิส ${p.name} (${++i}/${mine.length})`, 20000);
      const tracks = await T.playlistTracks(p.id);
      if (p.name === DLNAME) { S.dlId = p.id; S.dl = tracks; } else pls.push({ id: p.id, name: p.name, tracks });
    }
    for (const c of S.charts) { toast('กำลังโหลดชาร์ต ' + c.name, 20000); S.chartTracks[c.id] = await T.playlistTracks(c.id, 100); }
    S.playlists = pls; S.pullAt = Date.now();
    LS.set('pls', pls); LS.set('dl', S.dl); LS.set('dlId', S.dlId); LS.set('chartTracks', S.chartTracks); LS.set('pullAt', S.pullAt);
    hydrate(); toast(`อัปเดตแล้ว ${pls.length} เพลลิส · โหลดแล้ว ${S.dl.length} เพลง`);
  } catch (e) { toast('อัปเดตไม่สำเร็จ: ' + e.message, 8000); }
  S.busy = false; render();
}
async function fixUnmatched(k) {
  const x = LIB.find(l => l.k === k);
  if (!x) return;
  openSheet(`<h3>${esc(x.title)}</h3><p class="sub">${esc(x.folder)}/${esc(x.file)}</p><p class="sub">กำลังค้นใน TIDAL…</p>`);
  try {
    const res = (await T.search(((x.artists[0] || '') + ' ' + x.title).trim(), 10)).map(tr);
    openSheet(`<h3>เลือกเพลงที่ตรงกับไฟล์นี้</h3><p class="sub">${esc(x.file)}</p>${res.map(t => `<button class="pl" data-act="pickmatch" data-k="${esc(k)}" data-id="${esc(t.id)}"><div style="flex:1"><b>${esc(t.title)}${t.explicit ? ' · E' : ''}</b><small>${esc(t.artistText)}</small></div></button>`).join('') || '<p class="sub">ไม่เจอใน TIDAL</p>'}<button class="pl" data-act="close" style="justify-content:center;color:var(--mute)">ปิด</button>`);
  } catch (e) { toast(e.message, 6000); }
}
function showUnmatched() {
  openSheet(`<h3>จับคู่ไม่ได้ ${S.unmatched.length} ไฟล์</h3><p class="sub">แตะเพื่อเลือกเพลงใน TIDAL เอง</p>${S.unmatched.map(k => `<button class="pl" data-act="fix" data-k="${esc(k)}"><div style="flex:1"><b>${esc(k.split('/').slice(1).join('/'))}</b><small>${esc(k.split('/')[0])}</small></div></button>`).join('')}<button class="pl" data-act="close" style="justify-content:center;color:var(--mute)">ปิด</button>`);
}

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const tb = e.target.closest('.tabs button');
  if (tb) { go(tb.dataset.tab); return; }
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const a = el.dataset.act, t = REG[+el.dataset.i], j = +el.dataset.j;
  if (a === 'close') closeSheet();
  else if (a === 'chart') { S.set.chart = j; saveSet(); render(); }
  else if (a === 'add') openAdd(t);
  else if (a === 'addto') addTo(t, j);
  else if (a === 'wish') { S.wish.push(rawOf(t)); LS.set('wish', S.wish); closeSheet(); render(); toast('จดไว้ในรายการรอโหลดแล้ว'); }
  else if (a === 'unwish') { S.wish.splice(j, 1); LS.set('wish', S.wish); render(); }
  else if (a === 'login') {
    S.set.clientId = $('#cid').value.trim(); S.set.country = ($('#ctry').value.trim() || 'TH').toUpperCase(); saveSet();
    if (!S.set.clientId) { toast('ใส่ Client ID ก่อน'); return; }
    T.config(S.set); T.login().catch(err => toast(err.message, 6000));
  }
  else if (a === 'logout') { T.logout(); S.playlists = null; S.dl = []; S.dlId = null; ['pls', 'dl', 'dlId'].forEach(k => LS.set(k, null)); S.dl = []; hydrate(); render(); }
  else if (a === 'copyuri') { try { await navigator.clipboard.writeText(T.redirectUri()); toast('คัดลอกแล้ว'); } catch (err) { toast('คัดลอกไม่ได้ กดค้างที่ข้อความเพื่อคัดลอก'); } }
  else if (a === 'scan') scan(false);
  else if (a === 'pick') scan(true);
  else if (a === 'syncup') syncUp();
  else if (a === 'pull') pull();
  else if (a === 'unm') showUnmatched();
  else if (a === 'fix') fixUnmatched(el.dataset.k);
  else if (a === 'pickmatch') {
    const k = el.dataset.k, id = el.dataset.id;
    try { S.map[k] = id; LS.set('map', S.map); S.unmatched = S.unmatched.filter(x => x !== k); LS.set('unmatched', S.unmatched);
      await T.addTracks(await ensureDlPlaylist(), [id]); S.dl = await T.playlistTracks(S.dlId); LS.set('dl', S.dl); hydrate(); render(); showUnmatched(); toast('จับคู่แล้ว');
    } catch (err) { toast(err.message, 6000); }
  }
  else if (a === 'addchart') {
    const name = $('#chName').value.trim() || 'ชาร์ต', id = T.playlistId($('#chUrl').value);
    if (!id) { toast('ลิงก์ไม่ถูกต้อง ต้องเป็นลิงก์เพลลิส TIDAL'); return; }
    S.charts.push({ name, id }); LS.set('charts', S.charts); S.set.chart = S.charts.length - 1; saveSet();
    if (T.authed()) { try { toast('กำลังโหลดชาร์ต…', 20000); S.chartTracks[id] = await T.playlistTracks(id, 100); LS.set('chartTracks', S.chartTracks); toast('เพิ่มชาร์ตแล้ว'); } catch (err) { toast(err.message, 6000); } }
    render();
  }
  else if (a === 'delchart') { const c = S.charts.splice(j, 1)[0]; delete S.chartTracks[c.id]; LS.set('charts', S.charts); LS.set('chartTracks', S.chartTracks); S.set.chart = 0; saveSet(); render(); }
  else if (a === 'export') {
    const blob = new Blob([JSON.stringify({ app: 'dj-check', at: S.libAt, lib: S.lib })], { type: 'application/json' });
    const u = URL.createObjectURL(blob), l = document.createElement('a'); l.href = u; l.download = 'dj-check-library.json'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 2000);
  }
  else if (a === 'import') $('#importInput').click();
});
$('#importInput').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try { const d = JSON.parse(await f.text()); if (!Array.isArray(d.lib)) throw new Error('ไฟล์ไม่ใช่ของ DJ Check'); setLib(d.lib.filter(r => r && typeof r.file === 'string').map(r => ({ folder: String(r.folder || ''), file: r.file, size: +r.size || 0 }))); }
  catch (err) { toast('Import ไม่ได้: ' + err.message, 6000); }
});
document.addEventListener('change', e => { if (e.target.id === 'hideOwned') { S.set.hide = e.target.checked; saveSet(); render(); } });
let qt;
document.addEventListener('input', e => {
  if (e.target.id !== 'q') return;
  S.q = e.target.value; S.share = null; S.tres = []; renderRes();
  clearTimeout(qt);
  if (T.authed() && S.q.trim().length > 1) qt = setTimeout(async () => {
    const q = S.q;
    try { const r = (await T.search(q, 15)).map(tr); if (q === S.q) { S.tres = r; renderRes(); } } catch (err) { toast('ค้นหาใน TIDAL ไม่ได้: ' + err.message, 5000); }
  }, 450);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
$('#syncBtn').addEventListener('click', () => T.authed() ? pull() : go('settings'));
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (VIEWS[h] && h !== S.tab) go(h); });

/* ---------- start ---------- */
async function start() {
  T.config(S.set);
  try { if (await T.handleRedirect()) { toast('เชื่อม TIDAL แล้ว กำลังดึงเพลลิส…'); setTimeout(pull, 50); } }
  catch (e) { toast('เข้าสู่ระบบไม่สำเร็จ: ' + e.message, 8000); }
  hydrate();
  const p = new URLSearchParams(location.search);
  const shared = [p.get('title'), p.get('text'), p.get('url')].filter(Boolean).join(' ');
  if (shared) {
    history.replaceState(null, '', location.pathname + '#check');
    const id = (shared.match(/tidal\.com\/(?:browse\/)?track\/(\d+)/) || [])[1];
    S.q = shared.replace(/https?:\/\/\S+/g, '').replace(/listen to|on tidal|check out|ฟัง/gi, ' ').replace(/\s+/g, ' ').trim();
    S.tab = 'check';
    if (id && T.authed()) { try { const r = await T.getTracks([id]); if (r[0]) S.share = { track: tr(r[0]) }; S.q = ''; } catch (e) { toast(e.message, 5000); } }
  } else {
    const h = location.hash.slice(1);
    if (VIEWS[h]) S.tab = h;
  }
  render();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
window.DJC = { S, setLib, status, mk, parseTitle, dupGroups };
start();
}
