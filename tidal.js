/* TIDAL Developer API (openapi.tidal.com/v2) client: OAuth 2.1 PKCE login, playlists, search.
   Tracks are returned in a raw form {id, a: "Artist, Artist", t: "Title (Version)", e: explicit}. */
var T = (() => {
  const API = 'https://openapi.tidal.com/v2';
  const AUTH = 'https://login.tidal.com/authorize';
  const TOKEN = 'https://auth.tidal.com/v1/oauth2/token';
  const SCOPES = 'user.read collection.read playlists.read playlists.write search.read';
  const JSONAPI = 'application/vnd.api+json';
  const ls = {
    get(k) { try { return JSON.parse(localStorage.getItem('djc.t.' + k)); } catch (e) { return null; } },
    set(k, v) { try { v == null ? localStorage.removeItem('djc.t.' + k) : localStorage.setItem('djc.t.' + k, JSON.stringify(v)); } catch (e) {} }
  };
  let tok = ls.get('tok'), cfg = { clientId: '', country: 'TH' }, lastCall = 0;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const rand = n => b64url(crypto.getRandomValues(new Uint8Array(n)));
  const redirectUri = () => location.origin + location.pathname;

  async function login() {
    if (!window.crypto?.subtle) throw new Error('ต้องเปิดผ่าน https หรือ localhost');
    const verifier = rand(48), state = rand(16);
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    ls.set('pkce', { verifier, state, clientId: cfg.clientId });
    const q = new URLSearchParams({ response_type: 'code', client_id: cfg.clientId, redirect_uri: redirectUri(), scope: SCOPES, code_challenge_method: 'S256', code_challenge: challenge, state });
    location.href = AUTH + '?' + q;
  }
  async function tokenCall(body) {
    const r = await fetch(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error_description || j.error || ('token ' + r.status));
    tok = { access: j.access_token, refresh: j.refresh_token || tok?.refresh, exp: Date.now() + (j.expires_in || 3600) * 1000, clientId: body.client_id, uid: j.user_id || tok?.uid || null };
    ls.set('tok', tok);
  }
  async function handleRedirect() {
    const p = new URLSearchParams(location.search);
    if (!p.get('code') && !p.get('error')) return false;
    const pk = ls.get('pkce');
    history.replaceState(null, '', redirectUri() + location.hash);
    if (p.get('error')) throw new Error(p.get('error_description') || p.get('error'));
    if (!pk || pk.state !== p.get('state')) throw new Error('state ไม่ตรง ลองเข้าสู่ระบบใหม่');
    ls.set('pkce', null);
    await tokenCall({ grant_type: 'authorization_code', client_id: pk.clientId, code: p.get('code'), redirect_uri: redirectUri(), code_verifier: pk.verifier });
    return true;
  }
  async function fresh() {
    if (!tok) throw new Error('ยังไม่ได้เชื่อม TIDAL');
    if (Date.now() < tok.exp - 60000) return;
    if (!tok.refresh) { logout(); throw new Error('หมดเวลาเข้าสู่ระบบ กรุณาเชื่อม TIDAL ใหม่'); }
    await tokenCall({ grant_type: 'refresh_token', client_id: tok.clientId, refresh_token: tok.refresh });
  }
  function logout() { tok = null; ls.set('tok', null); }
  const abs = u => u.startsWith('http') ? u : u.startsWith('/v2/') ? 'https://openapi.tidal.com' + u : API + (u.startsWith('/') ? u : '/' + u);

  async function req(path, { method = 'GET', body } = {}, tries = 0) {
    await fresh();
    const wait = 220 - (Date.now() - lastCall);
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    const r = await fetch(abs(path), { method, headers: { Authorization: 'Bearer ' + tok.access, Accept: JSONAPI, ...(body ? { 'Content-Type': JSONAPI } : {}) }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 429 && tries < 6) { await sleep((+r.headers.get('Retry-After') || 2) * 1000 + tries * 500); return req(path, { method, body }, tries + 1); }
    if (r.status === 401 && tries < 1 && tok?.refresh) { tok.exp = 0; return req(path, { method, body }, tries + 1); }
    if (!r.ok) {
      const txt = await r.text().catch(() => '');
      let msg = txt.slice(0, 200);
      try { const j = JSON.parse(txt); msg = (j.errors || []).map(e => e.detail || e.title || e.code).join('; ') || msg; } catch (e) {}
      throw new Error(`TIDAL ${r.status}: ${msg}`);
    }
    return r.status === 204 ? null : r.json().catch(() => null);
  }
  const cc = () => 'countryCode=' + encodeURIComponent(cfg.country || 'TH');

  async function pages(path, max = 2000) {
    const data = [], included = [];
    let next = path;
    while (next && data.length < max) {
      const j = await req(next);
      if (!j) break;
      data.push(...(Array.isArray(j.data) ? j.data : j.data ? [j.data] : []));
      included.push(...(j.included || []));
      next = j.links?.next || null;
    }
    return { data, included };
  }
  async function uid() {
    if (tok?.uid) return tok.uid;
    const j = await req('/users/me');
    tok.uid = j.data.id;
    if (j.data.attributes?.country && !cfg.countryLocked) cfg.country = j.data.attributes.country;
    ls.set('tok', tok);
    return tok.uid;
  }
  function toRaw(t, artists) {
    const a = t.attributes || {};
    const names = (t.relationships?.artists?.data || []).map(r => artists.get(r.id)).filter(Boolean);
    return { id: t.id, a: names.join(', '), t: (a.title || '') + (a.version ? ` (${a.version})` : ''), e: !!a.explicit };
  }
  async function getTracks(ids) {
    const out = new Map();
    for (let i = 0; i < ids.length; i += 20) {
      const chunk = ids.slice(i, i + 20);
      let j = null;
      try { j = await req(`/tracks?${cc()}&include=artists&filter[id]=${chunk.map(encodeURIComponent).join(',')}`); } catch (e) { j = null; }
      if (!j || !Array.isArray(j.data) || (j.data.length === 0 && chunk.length)) {
        j = { data: [], included: [] };
        for (const id of chunk) {
          try { const one = await req(`/tracks/${encodeURIComponent(id)}?${cc()}&include=artists`); if (one?.data) { j.data.push(one.data); j.included.push(...(one.included || [])); } } catch (e) {}
        }
      }
      const artists = new Map((j.included || []).filter(x => x.type === 'artists').map(x => [x.id, x.attributes?.name]));
      for (const t of j.data) if (t.type === 'tracks') out.set(t.id, toRaw(t, artists));
    }
    return ids.map(id => out.get(String(id))).filter(Boolean);
  }
  async function myPlaylists() {
    const me = await uid();
    const tries = [`/playlists?${cc()}&filter[r.owners.id]=${encodeURIComponent(me)}`, `/userCollections/${encodeURIComponent(me)}/relationships/playlists?${cc()}&include=playlists`];
    let lastErr;
    for (const path of tries) {
      try {
        const { data, included } = await pages(path);
        const objs = [...data, ...included].filter(x => x.type === 'playlists' && x.attributes);
        const seen = new Map();
        for (const p of objs) seen.set(p.id, { id: p.id, name: p.attributes.name || 'ไม่มีชื่อ' });
        if (seen.size || data.length === 0) return [...seen.values()];
      } catch (e) { lastErr = e; }
    }
    if (lastErr) throw lastErr;
    return [];
  }
  async function playlistTracks(id, max = 2000) {
    const { data } = await pages(`/playlists/${encodeURIComponent(id)}/relationships/items?${cc()}`, max);
    const ids = data.filter(x => x.type === 'tracks').map(x => x.id).slice(0, max);
    return getTracks(ids);
  }
  async function search(q, limit = 10) {
    const { data } = await pages(`/searchResults/${encodeURIComponent(q)}/relationships/tracks?${cc()}`, limit);
    return getTracks(data.filter(x => x.type === 'tracks').map(x => x.id).slice(0, limit));
  }
  async function createPlaylist(name, description) {
    const j = await req('/playlists', { method: 'POST', body: { data: { type: 'playlists', attributes: { name, description, accessType: 'UNLISTED' } } } });
    return j.data.id;
  }
  async function addTracks(pid, ids) {
    for (let i = 0; i < ids.length; i += 20)
      await req(`/playlists/${encodeURIComponent(pid)}/relationships/items`, { method: 'POST', body: { data: ids.slice(i, i + 20).map(id => ({ id: String(id), type: 'tracks' })) } });
  }
  const playlistId = s => (String(s).match(/playlist\/([0-9a-f-]{36})/i) || String(s).match(/^([0-9a-f-]{36})$/i) || [])[1] || null;

  return {
    config(s) { cfg.clientId = s.clientId; cfg.country = s.country || 'TH'; cfg.countryLocked = !!s.country; },
    authed: () => !!tok, redirectUri, login, handleRedirect, logout,
    myPlaylists, playlistTracks, getTracks, search, createPlaylist, addTracks, playlistId
  };
})();
