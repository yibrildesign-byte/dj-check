/* Public Deezer API via JSONP (no login, no CORS needed). Used only as a reference for song names, charts and 30s previews.
   Tracks come back raw: {id, a: artist, t: title, e: explicit, p: preview url, img: cover url} */
var DZ = (() => {
  const CHARTS = [
    { key: 'world', name: 'Global', path: '/playlist/3155776842/tracks?limit=100' },
    { key: 'th', name: 'Thailand', path: '/playlist/1362524475/tracks?limit=100' },
    { key: 'us', name: 'USA', path: '/playlist/1313621735/tracks?limit=100' },
    { key: 'uk', name: 'UK', path: '/playlist/1111142221/tracks?limit=100' },
    { key: 'dance', name: 'Dance', path: '/chart/113/tracks?limit=100' },
    { key: 'hiphop', name: 'Hip-Hop', path: '/chart/116/tracks?limit=100' },
    { key: 'latin', name: 'Latin', path: '/chart/197/tracks?limit=100' },
    { key: 'pop', name: 'Pop', path: '/chart/132/tracks?limit=100' },
    { key: 'rnb', name: 'R&B', path: '/chart/165/tracks?limit=100' }
  ];
  let n = 0;
  function call(path) {
    return new Promise((ok, no) => {
      const cb = '__dz' + (++n) + Date.now();
      const s = document.createElement('script');
      const done = () => { clearTimeout(timer); delete window[cb]; s.remove(); };
      const timer = setTimeout(() => { done(); no(new Error('Deezer ไม่ตอบ ลองใหม่อีกครั้ง')); }, 15000);
      window[cb] = d => { done(); d && d.error ? no(new Error(d.error.message || 'Deezer error')) : ok(d); };
      s.onerror = () => { done(); no(new Error('ต่ออินเทอร์เน็ตไม่ได้')); };
      s.src = 'https://api.deezer.com' + path + (path.includes('?') ? '&' : '?') + 'output=jsonp&callback=' + cb;
      document.head.appendChild(s);
    });
  }
  const raw = t => {
    let title = t.title || '';
    if (t.title_version && !title.includes(t.title_version)) title += ' ' + t.title_version;
    return { id: t.id, a: t.artist?.name || '', t: title, e: !!t.explicit_lyrics, p: t.preview || '', img: t.album?.cover_small || '' };
  };
  async function chart(key) {
    const c = CHARTS.find(x => x.key === key);
    const d = await call(c.path);
    return (d.data || []).filter(t => t.type === 'track' || t.title).map(raw);
  }
  async function search(q, limit = 15) {
    const d = await call('/search/track?limit=' + limit + '&q=' + encodeURIComponent(q));
    return (d.data || []).map(raw);
  }
  return { CHARTS, chart, search };
})();
