/* Shteig front page: loads config/sources.json + data/shteig.json, renders every section, refreshes. */
(() => {
  'use strict';
  const REFRESH_MS = 10 * 60 * 1000;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const safe = (u) => (/^https?:\/\//i.test(u || '') ? u : '#');
  const vidOk = (id) => /^[\w-]{6,20}$/.test(id || '');
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } } };

  let cfg = { sections: [], sites: [], youtube: [], podcasts: [], stores: [], featured: { songs: [], talks: [] }, paths: [], steps: [] };
  let data = { articles: [], videos: [], episodes: [], products: [], status: [] };
  let seen = new Set();
  let pending = null;

  const ago = (iso) => {
    if (!iso) return '';
    const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    if (m < 60) return m <= 1 ? 'Just now' : m + ' min ago';
    const h = Math.round(m / 60); if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
    const d = Math.round(h / 24); if (d < 14) return d + (d === 1 ? ' day ago' : ' days ago');
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };
  const isNew = (iso) => iso && Date.now() - Date.parse(iso) < 6 * 3600e3;
  const when = (iso) => iso ? `<time dir="ltr" data-t="${esc(iso)}">${esc(ago(iso))}</time>${isNew(iso) ? '<span class="new">NEW</span>' : ''}` : '';
  // sharper thumbnails: ask for the HD image, fall back to the standard one when a video has none
  const thumb = (id, size = 'hqdefault') => `https://i.ytimg.com/vi/${id}/${size}.jpg`;
  const SHOWN = new Set();
  const facade = (id, label, big) => { if (!vidOk(id)) return ''; SHOWN.add(id); return `<button class="vid" data-vid="${esc(id)}" aria-label="Play ${esc(label)}"><img src="${thumb(id, big ? 'maxresdefault' : 'sddefault')}" data-fb="${thumb(id)}" onload="if(this.naturalWidth<200&&this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb=''}" onerror="if(this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb=''}" alt="" loading="lazy"></button>`; };
  const frame = (id) => `<iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}?autoplay=1&rel=0" title="YouTube video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
  let playingSrc = '';
  const ITEMS = new Map();
  const HEART = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.6 4.5 7.1 4.5c2 0 3.5 1.1 4.9 2.8 1.4-1.7 2.9-2.8 4.9-2.8 3.5 0 5.7 3.5 4.4 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg>';
  const who = (v) => v.speaker || v.channel || v.artist || '';
  const saveBtn = (key, item, cls = '') => { ITEMS.set(key, item); const on = !!window.Shteig?.isSaved(key); return `<button class="heart ${cls}" data-save="${esc(key)}" aria-pressed="${on}" aria-label="${on ? 'Saved' : 'Save'}" title="Save">${HEART}</button>`; };
  const followBtn = (name) => { if (!name) return ''; const on = !!window.Shteig?.follows(name); return `<button class="follow" data-follow="${esc(name)}" aria-pressed="${on}">${on ? 'Following' : '+ Follow'}</button>`; };
  const vcard = (v) => `<div class="vcard"><div class="vwrap">${facade(v.id, v.title)}${saveBtn('v:' + v.id, { type: 'video', id: v.id, title: v.title, by: who(v) })}</div><h3 dir="auto">${esc(v.title)}</h3><div class="meta"><b dir="auto">${esc(who(v))}</b>${when(v.published)}${followBtn(who(v))}</div></div>`;
  const epcard = (e) => `<div class="pcard"><img src="${esc(safe(e.image))}" alt="" loading="lazy"><div><span class="show" dir="auto">${esc(e.show)}</span><h3 dir="auto">${esc(e.title)}</h3><div class="pctl"><button class="play${e.audio === playingSrc ? ' on' : ''}" data-ep="${esc(e.audio)}">${e.audio === playingSrc ? 'Playing' : 'Play'}</button>${saveBtn('e:' + e.audio, { type: 'episode', audio: e.audio, title: e.title, show: e.show, image: e.image }, 'inline')}<span class="meta">${when(e.published)}${e.duration ? ' · ' + esc(fmtDur(e.duration)) : ''}</span></div>${followBtn(e.show)}</div></div>`;
  const listItem = (a) => `<li><a href="${esc(safe(a.link))}" target="_blank" rel="noopener"><strong dir="auto">${esc(a.title)}</strong><span class="meta"><b dir="auto">${esc(a.source)}</b>${when(a.published)}</span></a></li>`;
  const sec = (id) => cfg.sections.find((s) => s.id === id) || { name: id };

  // Click any video thumbnail to play it in place, with sound.
  document.addEventListener('click', (e) => {
    const un = e.target.closest('.preview');
    if (un) { const w = un.closest('.preview'); stopPreview(); const b = w ? w.previousElementSibling : null; if (b && b.classList.contains('vid')) playHere(b); return; }
    const b = e.target.closest('.vid');
    if (!b) return;
    stopPreview();
    playHere(b);
  });
  function playHere(b) {
    const id = b.dataset.vid;
    if (b.parentElement.classList.contains('player')) { b.parentElement.innerHTML = frame(id); return; }
    const w = document.createElement('div');
    w.className = 'player inline';
    w.innerHTML = frame(id);
    b.replaceWith(w);
  }

  /* ---------- previews: a video starts playing silently when it scrolls into view ---------- */
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const saveData = !!(navigator.connection && navigator.connection.saveData);
  const autoOn = () => !reduce && !saveData && store.get('shteig-autoplay', 'on') !== 'off';
  let current = null, pvTimer = 0;
  const visible = new Map();
  function startPreview(b) {
    if (current && current.btn === b) return;
    stopPreview();
    const id = b.dataset.vid;
    const w = document.createElement('div');
    w.className = 'preview';
    w.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}?autoplay=1&mute=1&controls=0&playsinline=1&rel=0&modestbranding=1&loop=1&playlist=${esc(id)}" title="Video preview" allow="autoplay; encrypted-media; picture-in-picture" tabindex="-1" onload="var f=this;setTimeout(function(){f.classList.add('on')},700)"></iframe><button class="pv-sound" aria-label="Play with sound"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9.5c1.2 1.4 1.2 3.6 0 5M18.5 7c2.5 2.8 2.5 7.2 0 10" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>Tap for sound</button>`;
    b.after(w); b.classList.add('previewing');
    current = { btn: b, wrap: w };
  }
  function stopPreview() {
    if (!current) return;
    current.wrap.remove(); current.btn.classList.remove('previewing');
    current = null;
  }
  function pickPreview() {
    clearTimeout(pvTimer);
    if (!autoOn()) { stopPreview(); return; }
    pvTimer = setTimeout(() => {
      if (document.hidden || document.querySelector('.player.inline iframe, #audiobar:not([hidden])') && !$('audio').paused) { stopPreview(); return; }
      if (document.querySelector('.player.inline')) { stopPreview(); return; } // someone is watching with sound
      // the visible video closest to the middle of the screen plays
      let best = null, bestD = Infinity; const mid = window.innerHeight / 2;
      visible.forEach((r, b) => { if (r < 0.7 || !b.isConnected) return; const bx = b.getBoundingClientRect(); const d = Math.abs(bx.top + bx.height / 2 - mid); if (d < bestD) { bestD = d; best = b; } });
      if (best) startPreview(best);
      else if (current && !(visible.get(current.btn) >= 0.35)) stopPreview();
    }, 650);
  }
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((ents) => {
    for (const en of ents) { if (en.intersectionRatio > 0) visible.set(en.target, en.intersectionRatio); else visible.delete(en.target); }
    pickPreview();
  }, { threshold: [0, 0.35, 0.7, 1] }) : null;
  function watchVideos() {
    if (!io) return;
    io.disconnect(); visible.clear();
    document.querySelectorAll('main .vid, .vstrip .vid').forEach((b) => { if (!b.closest('.player')) io.observe(b); });
  }
  window.addEventListener('scroll', () => { if (visible.size) pickPreview(); }, { passive: true });
  // keep watching when a filter or search swaps in new videos
  let moT = 0;
  if ('MutationObserver' in window) new MutationObserver((ms) => {
    if (ms.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 && (n.matches('.vid') || n.querySelector('.vid'))))) { clearTimeout(moT); moT = setTimeout(watchVideos, 150); }
  }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopPreview(); else pickPreview(); });
  function apPaint() {
    document.querySelectorAll('[data-autoplay]').forEach((b) => { const on = autoOn(); b.setAttribute('aria-pressed', on); b.textContent = (b.classList.contains('foot-ap') ? 'Auto-play video previews: ' : 'Auto-play: ') + (on ? 'On' : 'Off'); b.disabled = reduce || saveData; });
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-autoplay]'); if (!b) return;
    store.set('shteig-autoplay', autoOn() ? 'off' : 'on'); apPaint();
    if (autoOn()) pickPreview(); else stopPreview();
  });

  /* ---------- video strips between sections ---------- */
  function strips() {
    const all = data.videos.filter((v) => vidOk(v.id) && v.section !== 'music' && v.section !== 'biderman');
    const extra = [...(cfg.featured?.talks || []).map((t) => ({ ...t, channel: t.speaker })), ...((cfg.torahanytime || {}).best || []).map((v) => ({ ...v, channel: 'TorahAnytime' }))];
    const plan = [['watch1', ['inspiration', 'shiurim', 'hebrew']], ['watch2', ['shiurim', 'inspiration', 'hebrew']], ['watch3', ['inspiration', 'hebrew', 'shiurim']]];
    const used = new Set();
    for (const [id, order] of plan) {
      const el = $(id); if (!el) continue;
      const rank = (v) => { const i = order.indexOf(v.section); return i < 0 ? 9 : i; };
      const fresh = [...all].sort((a, b) => rank(a) - rank(b) || String(b.published).localeCompare(String(a.published))).filter((v) => !SHOWN.has(v.id) && !used.has(v.id));
      let pick = fresh.slice(0, 10);
      if (pick.length < 4) pick = pick.concat([...extra, ...all].filter((v) => !used.has(v.id) && !pick.includes(v)).slice(0, 8 - pick.length));
      pick = pick.filter((v, i, a) => vidOk(v.id) && a.findIndex((x) => x.id === v.id) === i);
      pick.forEach((v) => used.add(v.id));
      el.hidden = pick.length < 3;
      el.querySelector('.vreel').innerHTML = pick.map((v) => `<article class="vbig">${facade(v.id, v.title, true)}<div class="vb-meta"><h3 dir="auto">${esc(v.title)}</h3><div class="meta"><b dir="auto">${esc(who(v))}</b>${when(v.published)}</div></div></article>`).join('');
    }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.rnav'); if (!b) return;
    const reel = b.closest('.vstrip').querySelector('.vreel');
    reel.scrollBy({ left: +b.dataset.dir * reel.clientWidth * 0.8, behavior: 'smooth' });
  });

  /* ---------- hero: date, parsha + Shnayim Mikra, today's step, featured shiur ---------- */
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Shabbos'];
  const localKey = (d) => d.toLocaleDateString('en-CA');
  const niceRef = (b, e) => { const [bc, bv] = b.split(':'), [ec, ev] = e.split(':'); return bc === ec ? `${bc}:${bv}–${ev}` : `${bc}:${bv}–${ec}:${ev}`; };
  const parshas = (t) => String(t).replace(/^Parashat /, 'Parshas ');
  const tidy = (t) => String(t).replace(/^Kitzur Shulchan Arukh /, '').replace(/-E$/, '–end').replace(/(\d)-(\d)/g, '$1–$2');

  function drawClimb() {
    const W = 1200, H = 520;
    let s = `<defs><radialGradient id="sun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff4d6"/><stop offset=".55" stop-color="#f3c96f" stop-opacity=".6"/><stop offset="1" stop-color="#f3c96f" stop-opacity="0"/></radialGradient></defs>`;
    s += `<circle cx="1120" cy="60" r="200" fill="url(#sun)" opacity=".7"/>`;
    s += `<path d="M0 440 C 200 400 360 425 520 392 S 860 330 1040 345 S 1160 320 1200 315 V520 H0z" fill="#fff" opacity=".06"/>`;
    const n = 12;
    for (let i = 0; i < n; i++) {
      const x = 40 + i * ((W - 80) / n), w = (W - 80) / n - 6, h = 22 + i * 13;
      s += `<rect x="${x.toFixed(1)}" y="${H - h}" width="${w.toFixed(1)}" height="${h}" rx="6" fill="#fff" opacity="${(0.04 + i * 0.009).toFixed(3)}"/>`;
      s += `<rect x="${x.toFixed(1)}" y="${H - h}" width="${w.toFixed(1)}" height="2.5" rx="1.2" fill="#f3c96f" opacity="${(0.2 + i * 0.04).toFixed(2)}"/>`;
    }
    $('climb').innerHTML = s;
  }

  function hero() {
    const now = new Date();
    const key = localKey(now);
    const d = data.today?.days?.[key];
    let heb = '';
    try { heb = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric' }).format(now); } catch (e) { /* older browser */ }
    $('hd').innerHTML = `<b>${esc(DAYS[now.getDay()])}</b> · ${esc(now.toLocaleDateString('en-US', { month: 'long', day: 'numeric' }))} · ${esc(d ? d.hdate.replace(/(\d+)(st|nd|rd|th) of /, '$1 ') : heb)}${d ? `<span class="hdhe"><i class="sep"> · </i><bdi lang="he">${esc(d.dayHe)}, ${esc(d.hdateHe)}</bdi></span>` : ''}`;
    $('hol').innerHTML = d ? (d.holidays || []).filter((h) => !(cfg.hideHolidays || []).some((x) => String(h.en).toLowerCase().includes(String(x).toLowerCase()))).map((h) => `<span>${esc(h.en)} <i lang="he" dir="rtl">${esc(h.he)}</i></span>`).join('') : '';

    // quote of the day: same quote for everyone all day, a new one each day
    const qs = cfg.quotes || [];
    if (qs.length) {
      const forced = +new URLSearchParams(location.search).get('quote');
      const dayNum = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5);
      const q = qs[(Number.isInteger(forced) && forced > 0 ? forced - 1 : dayNum) % qs.length];
      $('qhe').textContent = q.he || ''; $('qhe').hidden = !q.he; $('qen').textContent = q.en;
      $('qby').innerHTML = `<b>${esc(q.who)}</b> · ${esc(q.source)}`;
      $('quote').hidden = false;
    }

    const box = $('parsha');
    if (d && d.parsha) {
      const a = d.aliyah, n = a ? a.n : 0;
      const bars = Array.from({ length: 7 }, (_, k) => `<i class="${k + 1 < n ? 'done' : k + 1 === n ? 'now' : ''}" style="height:${35 + k * 10}%"></i>`).join('');
      box.hidden = false;
      box.innerHTML = `<div class="pm-top"><b>${esc(parshas(d.parsha.en))}</b><span lang="he" dir="rtl">${esc(d.parsha.he)}</span></div>
        ${a ? `<div class="pm-sm">Shnayim Mikra today, <strong>${esc(a.name)}</strong>: ${esc(a.book)} ${esc(niceRef(a.from, a.to))}${a.verses ? ` (${a.verses} pesukim)` : ''}</div><div class="pm-bars" title="One aliyah a day, Sunday to Shabbos">${bars}</div>
        <div class="pm-links"><a class="main" href="${esc(safe(a.url))}" target="_blank" rel="noopener">Learn today's aliyah</a><a href="${esc(safe(a.targum))}" target="_blank" rel="noopener">Targum</a>${d.parsha.url ? `<a href="${esc(safe(d.parsha.url))}" target="_blank" rel="noopener">Whole parsha</a>` : ''}</div>` : ''}`;
    } else box.hidden = true;

    // today's step
    const steps = cfg.steps.length ? cfg.steps : ['Learn something new today.'];
    const doy = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 864e5);
    $('steptext').textContent = steps[doy % steps.length];
    const btn = $('stepdone');
    const paint = () => {
      const done = store.get('shteig-done', []);
      const on = done.includes(key);
      btn.setAttribute('aria-pressed', on);
      btn.textContent = on ? '✓ Done for today' : 'I did it';
      const week = done.filter((x) => Date.now() - Date.parse(x) < 7 * 864e5).length;
      $('streak').textContent = week ? week + (week === 1 ? ' step' : ' steps') + ' this week' : '';
    };
    btn.onclick = () => { let done = store.get('shteig-done', []); done = done.includes(key) ? done.filter((x) => x !== key) : [...done, key].slice(-60); store.set('shteig-done', done); paint(); };
    paint();

    // featured shiur + up next
    const pool = [...data.videos.filter((v) => v.section === 'shiurim'), ...cfg.featured.talks.map((t) => ({ ...t, channel: t.speaker }))].filter((v) => vidOk(v.id))
      .sort((a, b) => (window.Shteig?.follows(who(b)) ? 1 : 0) - (window.Shteig?.follows(who(a)) ? 1 : 0));
    const [f, ...rest] = pool;
    const setFeat = (v, play) => {
      $('feature').innerHTML = play ? frame(v.id) : facade(v.id, v.title, true);
      $('featkick').textContent = v.published && isNew(v.published) ? 'New shiur' : 'Featured shiur';
      $('feattitle').textContent = v.title;
      $('featby').textContent = who(v) + (v.published ? ' · ' + ago(v.published) : '');
    };
    if (f) setFeat(f, false);
    const next = rest.slice(0, 3);
    $('upnext').innerHTML = next.map((v, i) => `<button data-i="${i}"><img src="${thumb(v.id)}" alt="" loading="lazy"><span dir="auto">${esc(v.title)}</span></button>`).join('');
    $('upnext').onclick = (e) => { const b = e.target.closest('button'); if (b) setFeat(next[+b.dataset.i], true); };
  }

  /* ---------- today's learning: slim bar, opens to all schedules ---------- */
  let dayKey = localKey(new Date());
  const QUICK = ['dafyomi', 'mishnayomi', 'dirshudafhalacha', 'rambam3'];
  function learning() {
    const days = data.today?.days || {};
    const keys = Object.keys(days).sort();
    const realToday = localKey(new Date());
    const td = days[realToday];
    $('learning').hidden = !keys.length;
    if (!keys.length) return;
    const all = td ? td.groups.flatMap((g) => g.items) : [];
    const mineP = window.Shteig?.profile.programs || [];
    $('lbchips').innerHTML = (mineP.length ? mineP : QUICK).map((id) => all.find((x) => x.id === id)).filter(Boolean).map((x) => `<span>${esc(x.label.replace(/ \(.*\)$/, ''))} <b>${esc(tidy(x.title))}</b></span>`).join('');
    $('lbmore').textContent = `All ${all.length || 22} schedules`;
    if (!days[dayKey]) dayKey = td ? realToday : keys[0];
    const d = days[dayKey];
    const i = keys.indexOf(dayKey);
    $('dprev').disabled = i <= 0; $('dnext').disabled = i >= keys.length - 1;
    const diff = Math.round((Date.parse(dayKey) - Date.parse(realToday)) / 864e5);
    $('dlabel').textContent = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : DAYS[new Date(dayKey + 'T12:00').getDay()] + ' ' + new Date(dayKey + 'T12:00').getDate();
    $('sched').innerHTML = d.groups.map((g) => `<div class="sgroup"><h3>${esc(g.group)}</h3><ul>${g.items.map((x) => `<li><a ${x.url ? `href="${esc(safe(x.url))}" target="_blank" rel="noopener"` : ''}><span class="n">${esc(x.label)}</span><span class="h" lang="he" dir="rtl">${esc(x.he)}</span><span class="t" dir="auto">${esc(tidy(x.title))}</span>${x.heTitle && x.heTitle !== x.title ? `<span class="ht" lang="he" dir="rtl">${esc(x.heTitle.replace(/^Kitzur Shulchan Arukh /, ''))}</span>` : ''}</a><button class="pstar" data-prog="${esc(x.id)}" aria-pressed="${!!window.Shteig?.hasProgram(x.id)}" aria-label="Add ${esc(x.label)} to my learning" title="Add to my learning">★</button></li>`).join('')}</ul></div>`).join('');
  }
  $('dprev').onclick = () => { const k = Object.keys(data.today?.days || {}).sort(); const i = k.indexOf(dayKey); if (i > 0) { dayKey = k[i - 1]; learning(); } };
  $('dnext').onclick = () => { const k = Object.keys(data.today?.days || {}).sort(); const i = k.indexOf(dayKey); if (i >= 0 && i < k.length - 1) { dayKey = k[i + 1]; learning(); } };

  /* ---------- sections ---------- */
  function filters(el, names, onPick) {
    let cur = 'All';
    const paint = () => { el.innerHTML = ['All', ...names].map((n) => `<button aria-pressed="${n === cur}" data-n="${esc(n)}">${esc(n)}</button>`).join(''); };
    el.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; cur = b.dataset.n; paint(); onPick(cur); };
    paint(); onPick(cur);
  }

  function shiurim() {
    const vids = data.videos.filter((v) => v.section === 'shiurim');
    const list = vids.length ? vids : cfg.featured.talks.map((t) => ({ ...t, channel: t.speaker }));
    const fol = (v) => (window.Shteig?.follows(who(v)) ? 0 : 1);
    list.sort((a, b) => fol(a) - fol(b));
    const names = [...new Set(list.map(who))].slice(0, 12);
    filters($('vfilters'), names.length > 1 ? names : [], (n) => {
      const pick = (n === 'All' ? list : list.filter((v) => who(v) === n)).slice(0, 9);
      $('vgrid').innerHTML = pick.map(vcard).join('') || '<p class="empty">New shiurim appear here.</p>';
    });
    const ta = cfg.torahanytime || { best: [], lectures: [] };
    $('tabest').innerHTML = ta.best.map((v) => vcard({ ...v, channel: 'TorahAnytime' })).join('');
    $('talinks').innerHTML = ta.lectures.map((l) => `<a href="${esc(safe(l.url))}" target="_blank" rel="noopener"><b>${esc(l.title)}</b><span>${esc(l.speaker)} · TorahAnytime</span></a>`).join('') + (ta.speakersUrl ? `<a class="all" href="${esc(safe(ta.speakersUrl))}" target="_blank" rel="noopener"><b>Browse every TorahAnytime speaker</b><span>torahanytime.com</span></a>` : '');
    const arts = data.articles.filter((a) => a.section === 'shiurim').slice(0, 9);
    $('tlist').innerHTML = arts.length ? arts.map(listItem).join('') : cfg.sites.filter((s) => s.section === 'shiurim').map((s) => `<li><a href="${esc(safe(s.url))}" target="_blank" rel="noopener"><strong>${esc(s.name)}</strong><span class="meta">${esc(s.desc)}</span></a></li>`).join('');
  }

  // podcasts + global audio player
  function podcasts() {
    const per = {};
    const eps = data.episodes.filter((e) => (per[e.show] = (per[e.show] || 0) + 1) <= 2);
    const topics = [...new Set(cfg.podcasts.map((p) => p.topic))];
    filters($('pfilters'), topics, (t) => {
      if (!eps.length) {
        const shows = cfg.podcasts.filter((p) => t === 'All' || p.topic === t);
        $('pgrid').innerHTML = shows.map((p) => `<div class="pcard"><img src="assets/brand/logo-mark.svg" alt=""><div><span class="show">${esc(p.topic)}</span><h3>${esc(p.name)}</h3><div class="pctl"><a class="play" href="https://podcasts.apple.com/podcast/id${esc(p.apple)}" target="_blank" rel="noopener">Listen</a><span class="meta">${esc(p.host)}</span></div></div></div>`).join('');
        return;
      }
      const pick = (t === 'All' ? eps : eps.filter((e) => e.topic === t)).slice(0, 12);
      $('pgrid').innerHTML = pick.map(epcard).join('');
    });
  }
  function fmtDur(d) {
    if (/^\d+$/.test(d)) { const s = +d, h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? `${h} hr ${m} min` : `${m} min`; }
    const p = d.split(':').map(Number); if (p.length === 3) return p[0] ? `${p[0]} hr ${p[1]} min` : `${p[1]} min`; if (p.length === 2) return `${p[0]} min`; return d;
  }
  function playEp(e) {
    if (!e) return;
    const a = $('audio');
    $('audiobar').hidden = false; document.body.classList.add('playing');
    $('abimg').src = safe(e.image); $('abtitle').textContent = e.title; $('abshow').textContent = e.show;
    if (a.src !== e.audio) { a.src = e.audio; }
    a.play().catch(() => { /* user can press play */ });
    playingSrc = e.audio;
    document.querySelectorAll('[data-ep]').forEach((b) => { const on = b.dataset.ep === playingSrc; b.classList.toggle('on', on); b.textContent = on ? 'Playing' : 'Play'; });
  }
  $('abclose').onclick = () => { const a = $('audio'); a.pause(); $('audiobar').hidden = true; document.body.classList.remove('playing'); playingSrc = ''; document.querySelectorAll('[data-ep]').forEach((b) => { b.classList.remove('on'); b.textContent = 'Play'; }); };

  // music
  function music() {
    const songs = cfg.featured.songs.filter((s) => vidOk(s.id));
    const set = (i, play) => {
      const s = songs[i]; if (!s) return;
      $('mplayer').innerHTML = play ? frame(s.id) : facade(s.id, s.title, true);
      $('mnow').textContent = 'Most moving songs';
      $('mlist').querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-current', k === i));
    };
    $('mlist').innerHTML = songs.map((s, i) => `<li><button data-i="${i}"><span><strong dir="auto">${esc(s.title)}</strong><span dir="auto">${esc(s.artist)}</span></span></button></li>`).join('');
    $('mlist').onclick = (e) => { const b = e.target.closest('button'); if (b) set(+b.dataset.i, true); };
    set(0, false);
    const fresh = data.videos.filter((v) => v.section === 'music').slice(0, 14);
    $('mnew').innerHTML = fresh.length ? fresh.map(vcard).join('') : '<p class="empty" style="color:#b9b2ea">New songs from the singers\' YouTube channels appear here.</p>';
  }

  function inspiration() {
    const arts = data.articles.filter((a) => a.section === 'inspiration');
    const withImg = [...arts.filter((a) => a.image), ...arts.filter((a) => !a.image)].slice(0, 6).sort((a, b) => String(b.published).localeCompare(String(a.published)));
    $('igrid').innerHTML = withImg.length ? withImg.map((a) => `<a class="acard" href="${esc(safe(a.link))}" target="_blank" rel="noopener"><span class="img${a.image ? '' : ' noimg'}">${a.image ? `<img src="${esc(safe(a.image))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}<span>${esc(a.source)}</span></span><span class="body"><h3 dir="auto">${esc(a.title)}</h3><p dir="auto">${esc(a.summary)}</p><span class="meta"><b>${esc(a.source)}</b>${when(a.published)}</span></span></a>`).join('')
      : cfg.sites.filter((s) => s.section === 'inspiration').map((s) => `<a class="acard" href="${esc(safe(s.url))}" target="_blank" rel="noopener"><span class="img noimg"><span>${esc(s.name)}</span></span><span class="body"><h3>${esc(s.name)}</h3><p>${esc(s.desc)}</p></span></a>`).join('');
    const talks = [...data.videos.filter((v) => v.section === 'inspiration').slice(0, 8), ...cfg.featured.talks.map((t) => ({ ...t, channel: t.speaker }))];
    $('talks').innerHTML = talks.map(vcard).join('');
  }

  function biderman() {
    const B = cfg.biderman || { fallback: [], links: [] };
    let clips = data.videos.filter((v) => v.section === 'biderman' && vidOk(v.id));
    if (!clips.length) clips = B.fallback.map((v) => ({ ...v, channel: 'Reb Elimelech Biderman' }));
    const [top, ...rest] = clips;
    const show = (v, play) => {
      $('bidplayer').innerHTML = play ? frame(v.id) : facade(v.id, v.title, true);
      $('bidtitle').textContent = v.title;
      $('bidmeta').innerHTML = `<b>Reb Elimelech Biderman</b>${when(v.published)}`;
    };
    if (top) show(top, false);
    $('bidrail').innerHTML = rest.slice(0, 10).map((v) => `<div class="vcard"><div class="vwrap">${facade(v.id, v.title)}</div><h3 dir="auto">${esc(v.title)}</h3><div class="meta">${when(v.published)}</div></div>`).join('');
    const tw = (cfg.print?.featured || []).find((f) => f.kind === 'wellsprings');
    const iss = ((data.print || []).find((x) => tw && x.name === tw.name) || {}).issues || [];
    $('bidtw').innerHTML = tw ? `<a class="bid-twcard" href="${esc(safe(iss[0]?.url || tw.archive))}" target="_blank" rel="noopener"><span class="bid-twc" lang="he" dir="rtl">באר הפרשה</span><span><b>Torah Wellsprings</b><span dir="auto">${esc(iss[0]?.title || 'This week\'s issue')}</span></span><span class="go">Read →</span></a>` : '';
    $('bidlinks').innerHTML = B.links.map((l) => `<a href="${esc(safe(l.url))}" target="_blank" rel="noopener" dir="auto">${esc(l.name)}</a>`).join('');
  }

  function hebrew() {
    const vids = data.videos.filter((v) => v.section === 'hebrew').slice(0, 6);
    $('hvgrid').innerHTML = vids.length ? vids.map(vcard).join('') : '<p class="empty">שיעורים חדשים מהידברות, הרב זמיר כהן ודרשו יופיעו כאן.</p>';
    const arts = data.articles.filter((a) => a.section === 'hebrew').slice(0, 10);
    $('hlist').innerHTML = arts.length ? arts.map(listItem).join('') : cfg.sites.filter((s) => s.section === 'hebrew').map((s) => `<li><a href="${esc(safe(s.url))}" target="_blank" rel="noopener"><strong>${esc(s.name)}</strong><span class="meta">${esc(s.desc)}</span></a></li>`).join('');
  }

  function seforim() {
    // interleave stores so one store doesn't fill the row
    const by = {}; for (const p of data.products) (by[p.store] = by[p.store] || []).push(p);
    const lists = Object.values(by); const mix = [];
    for (let i = 0; mix.length < 24 && lists.some((l) => l[i]); i++) for (const l of lists) if (l[i]) mix.push(l[i]);
    const money = (p) => { const n = Number(p); return Number.isFinite(n) ? '$' + n.toFixed(2) : ''; };
    $('books').innerHTML = mix.length ? mix.map((p) => `<a class="book" href="${esc(safe(p.link))}" target="_blank" rel="noopener"><span class="cover"><img src="${esc(safe(p.image))}" alt="" loading="lazy"></span><h3 dir="auto">${esc(p.title)}</h3><span class="price">${esc(money(p.price))}</span><span class="st"> · ${esc(p.store)}</span></a>`).join('')
      : '<p class="empty">New arrivals from the stores below appear here.</p>';
    const feat = cfg.stores.filter((s) => s.featured);
    const link = (s, u) => (u || s.url) + (s.ref ? (s.ref.startsWith('?') ? s.ref : '?' + s.ref) : '');
    $('featstore').innerHTML = feat.map((s) => `<div class="feature-store"><div><span class="fs-k">Featured seforim store</span><h3>${esc(s.name)}</h3><p>${esc(s.desc)}</p></div><div class="btns">${s.newUrl ? `<a class="main" href="${esc(safe(link(s, s.newUrl)))}" target="_blank" rel="noopener">New releases</a>` : ''}<a href="${esc(safe(link(s)))}" target="_blank" rel="noopener">Shop ${esc(s.name)}</a></div></div>`).join('');
    $('stores').innerHTML = cfg.stores.filter((s) => !s.featured).map((s) => { const u = s.url + (s.ref ? (s.ref.startsWith('?') ? s.ref : '?' + s.ref) : ''); return `<a class="store" href="${esc(safe(u))}" target="_blank" rel="noopener"><span><strong>${esc(s.name)}</strong><span>${esc(s.desc)}</span></span><span class="shop">Shop</span></a>`; }).join('');
  }

  function paths() {
    $('paths').innerHTML = cfg.paths.map((p) => `<div class="path"><h3>${esc(p.title)}</h3><span class="phe" lang="he">${esc(p.he)}</span><p>${esc(p.what)}</p><div class="first"><b>First step:</b> ${esc(p.step)}</div><div class="links">${p.links.map(([n, u]) => `<a href="${esc(u.startsWith('#') ? u : safe(u))}"${u.startsWith('#') ? '' : ' target="_blank" rel="noopener"'}>${esc(n)}</a>`).join('')}</div></div>`).join('');
  }

  function directory() {
    const live = new Set(data.status.filter((s) => s.ok && s.count).map((s) => s.name));
    const rows = [
      ...cfg.sites.map((s) => [s.name, s.url, s.desc]),
      ...cfg.youtube.map((y) => [y.name, 'https://www.youtube.com/channel/' + y.id, 'YouTube · ' + sec(y.section).name]),
      ...cfg.podcasts.map((p) => [p.name, 'https://podcasts.apple.com/podcast/id' + p.apple, 'Podcast · ' + p.host]),
      ...cfg.stores.map((s) => [s.name, s.url, 'Seforim · ' + s.desc]),
    ];
    $('dir').innerHTML = rows.map(([n, u, d]) => `<a href="${esc(safe(u))}" target="_blank" rel="noopener"><strong dir="auto">${esc(n)}</strong>${live.has(n) ? '<span class="live">● LIVE</span>' : ''}<span dir="auto">${esc(d)}</span></a>`).join('');
    $('srccount').textContent = rows.length + ' sites, channels, podcasts and stores';
  }

  /* ---------- Torah in print ---------- */
  function printSection() {
    const P = cfg.print || { featured: [], more: [], directories: [] };
    const got = new Map((data.print || []).map((x) => [x.name, x]));
    const td = data.today?.days?.[localKey(new Date())];
    if (td && td.parsha) $('printsub').textContent = `${parshas(td.parsha.en)}: this week's parsha sheets and booklets, to read now or print for Shabbos`;
    const fresh = (d) => d && Date.now() - Date.parse(d) < 8 * 864e5;
    const langName = (l) => (l === 'he' ? 'עברית' : 'English');
    $('pfeat').innerHTML = P.featured.map((f) => {
      const g = got.get(f.name) || {}; const iss = g.issues || [];
      const he = f.lang === 'he';
      return `<div class="booklet"><a class="bcover" href="${esc(safe(iss[0]?.url || f.archive))}" target="_blank" rel="noopener" style="--bc:${esc(f.color || '#4b3fae')}"><span class="brule"></span><span class="bhe" lang="he" dir="rtl">${esc(f.he || f.name)}</span>${he ? '' : `<span class="ben">${esc(f.name)}</span>`}<span class="bby" dir="auto">${esc(f.by)}</span></a>
        <div class="binfo">${iss.length ? `<span class="bissue" dir="auto">${esc(iss[0].title)}</span><span class="meta">${fresh(iss[0].date) ? '<span class="new">New</span>' : when(iss[0].date)}</span>` : '<span class="bissue">New issue every week</span>'}
        <div class="bbtns">${iss.map((i) => `<a class="read" href="${esc(safe(i.url))}" target="_blank" rel="noopener">${iss.length > 1 ? 'Read · ' + esc(langName(i.lang)) : 'Read this week'}</a>`).join('')}<a class="arch" href="${esc(safe(f.archive))}" target="_blank" rel="noopener">Archive</a></div></div></div>`;
    }).join('');
    filters($('prfilters'), ['English', 'עברית'], (t) => {
      const list = P.more.filter((m) => t === 'All' || (t === 'English' ? m.lang === 'en' : m.lang === 'he'));
      $('pmore').innerHTML = list.map((m) => {
        const g = got.get(m.name) || {}; const i = (g.issues || [])[0];
        return `<div class="pitem"><div><strong dir="auto">${esc(m.name)}</strong><span dir="auto">${esc(m.by)}</span>${i ? `<em dir="auto">${esc(i.title)}</em>` : ''}</div><a class="read sm" href="${esc(safe(i ? i.url : m.url))}" target="_blank" rel="noopener">${i ? 'Read PDF' : 'Open'}</a></div>`;
      }).join('');
    });
    $('pdirs').innerHTML = (P.directories || []).map((d) => `<a href="${esc(safe(d.url))}" target="_blank" rel="noopener"><b>${esc(d.name)}</b><span>${esc(d.desc)}</span></a>`).join('');
  }

  /* ---------- zmanim by zip code (calculated on the visitor's device with Hebcal) ---------- */
  const ZL = [['alotHaShachar', 'Alos HaShachar', 'עלות השחר'], ['misheyakir', 'Misheyakir', 'משיכיר'], ['sunrise', 'Netz HaChamah', 'הנץ החמה'], ['sofZmanShmaMGA', 'Sof Zman Shma, Magen Avraham', 'סוף זמן ק״ש מג״א'], ['sofZmanShma', 'Sof Zman Shma, Gra', 'סוף זמן ק״ש גר״א'], ['sofZmanTfilla', 'Sof Zman Tefillah, Gra', 'סוף זמן תפילה'], ['chatzot', 'Chatzos', 'חצות'], ['minchaGedola', 'Mincha Gedolah', 'מנחה גדולה'], ['minchaKetana', 'Mincha Ketanah', 'מנחה קטנה'], ['plagHaMincha', 'Plag HaMincha', 'פלג המנחה'], ['sunset', 'Shkiah', 'שקיעה'], ['tzeit', 'Tzeis HaKochavim', 'צאת הכוכבים'], ['tzeit72', 'Tzeis, 72 minutes', 'צאת ר״ת']];
  const getPlace = () => window.Shteig?.place || store.get('shteig-place', null);
  const savePlace = (pl) => { store.set('shteig-place', pl); if (window.Shteig) window.Shteig.setPlace(pl); else zmanim(); };
  function zTimes(pl, date) {
    const hc = window.hebcal;
    const z = new hc.Zmanim(new hc.GeoLocation(null, pl.lat, pl.lng, 0, pl.tz), date, false);
    const t = {}; for (const [k] of ZL) if (typeof z[k] === 'function') t[k] = z[k]();
    t.tzeit = z.tzeit(8.5); t.tzeit72 = new Date(t.sunset.getTime() + 72 * 60000);
    return t;
  }
  const fmtT = (d, tz) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz }).toLowerCase().replace(' ', ' ');
  const inHM = (ms) => { const m = Math.round(ms / 60000); return m < 60 ? `in ${m} min` : `in ${Math.floor(m / 60)}h ${m % 60}m`; };
  function zmanim() {
    const pl = getPlace();
    if (!pl) { $('zplace').textContent = 'Set your zip code for local zmanim'; $('znext').textContent = ''; $('zchips').innerHTML = ''; $('zgrid').innerHTML = ''; return; }
    if (!window.hebcal) { window.addEventListener('load', zmanim, { once: true }); return; }
    const now = new Date(); const t = zTimes(pl, now);
    $('zplace').textContent = pl.name;
    const next = ZL.map(([k, en]) => [k, en, t[k]]).find(([, , d]) => d && d > now);
    $('znext').innerHTML = next ? `Next: <b>${esc(next[1].replace(/, .*$/, ''))} ${esc(fmtT(next[2], pl.tz))}</b> <i>${esc(inHM(next[2] - now))}</i>` : '';
    // this week's Shabbos: candles 18 minutes before Friday's shkiah, havdalah at tzeis Motzei Shabbos
    const fri = new Date(now); fri.setDate(now.getDate() + ((5 - now.getDay() + 7) % 7)); if (now.getDay() === 6) fri.setDate(now.getDate() - 1);
    const sat = new Date(fri); sat.setDate(fri.getDate() + 1);
    const candles = new Date(zTimes(pl, fri).sunset.getTime() - 18 * 60000), havdalah = zTimes(pl, sat).tzeit;
    $('zchips').innerHTML = [['Netz', t.sunrise], ['Sof Zman Shma', t.sofZmanShma], ['Shkiah', t.sunset], ['Candles Fri', candles]].map(([n, d]) => `<span>${esc(n)} <b>${esc(fmtT(d, pl.tz))}</b></span>`).join('');
    $('zgrid').innerHTML = ZL.map(([k, en, he]) => `<div class="zrow${next && next[0] === k ? ' now' : ''}${t[k] < now ? ' past' : ''}"><span class="zn">${esc(en)}</span><span class="zh" lang="he" dir="rtl">${esc(he)}</span><b>${esc(fmtT(t[k], pl.tz))}</b></div>`).join('')
      + `<div class="zrow shab"><span class="zn">Candle lighting, Friday</span><span class="zh" lang="he" dir="rtl">הדלקת נרות</span><b>${esc(fmtT(candles, pl.tz))}</b></div><div class="zrow shab"><span class="zn">Havdalah, Motzei Shabbos</span><span class="zh" lang="he" dir="rtl">הבדלה</span><b>${esc(fmtT(havdalah, pl.tz))}</b></div>`;
    if (pl.zip) $('zip').value = pl.zip;
  }
  $('zform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const zip = $('zip').value.trim();
    if (!/^\d{5}$/.test(zip)) { $('zmsg').textContent = 'Please enter a 5-digit zip code.'; return; }
    $('zmsg').textContent = 'Looking up ' + zip + '…';
    try {
      const r = await fetch('https://www.hebcal.com/zmanim?cfg=json&zip=' + zip);
      const j = await r.json();
      const L = j.location;
      if (!L || typeof L.latitude !== 'number') throw new Error(j.error || 'not found');
      savePlace({ zip, lat: L.latitude, lng: L.longitude, tz: L.tzid, name: (L.name || zip).replace(/, United States$/, '') + ' ' + zip });
      $('zmsg').textContent = '';
    } catch (err) { $('zmsg').textContent = 'We couldn\'t find that zip code. Try again, or use your location.'; }
  });
  $('zgeo').onclick = () => {
    if (!navigator.geolocation) { $('zmsg').textContent = 'Your browser can\'t share your location.'; return; }
    $('zmsg').textContent = 'Finding your location…';
    navigator.geolocation.getCurrentPosition((p) => { savePlace({ lat: p.coords.latitude, lng: p.coords.longitude, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, name: 'Your location' }); $('zmsg').textContent = ''; },
      () => { $('zmsg').textContent = 'Location wasn\'t shared. You can type your zip code instead.'; }, { maximumAge: 864e5, timeout: 15000 });
  };
  setInterval(() => { if (getPlace()) zmanim(); }, 60000);

  /* ---------- learning tools ---------- */
  const ICONS = { shield: 'M12 3l7 3v5.5c0 4.5-3 8-7 9.5-4-1.5-7-5-7-9.5V6z M8.8 12l2.2 2.2 4.2-4.4', book: 'M4 5.5C6.5 4.5 9.5 4.5 12 6c2.5-1.5 5.5-1.5 8-.5V19c-2.5-1-5.5-1-8 .5-2.5-1.5-5.5-1.5-8-.5z M12 6v13.5', library: 'M4 4h4v16H4z M10 4h4v16h-4z M16 5l3.5-1 2.5 15.5-3.5 1z', play: 'M3 5h18v12H3z M10 8.5l4.5 2.5-4.5 2.5z M8 21h8', chart: 'M4 20V10 M10 20V4 M16 20v-7 M22 20H2', search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z M15.5 15.5L21 21', dict: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z M5 17a3 3 0 0 1 3-3h11 M9 8h6', calendar: 'M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5', candle: 'M10 10h4v11h-4z M12 3c1.5 2 1.5 3.5 0 5-1.5-1.5-1.5-3 0-5z', sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M12 2v2 M12 20v2 M2 12h2 M20 12h2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4', pin: 'M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z M12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M2.5 20a6.5 6.5 0 0 1 13 0 M16 4.5a3.5 3.5 0 0 1 0 6.5 M18 14.5a6.5 6.5 0 0 1 3.5 5.5', phone: 'M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z' };
  const icon = (k) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[k] || ICONS.book}"/></svg>`;
  function toolLinks() {
    const link = (t) => `<a class="tlink" href="${esc(safe(t.url))}" target="_blank" rel="noopener"><span class="ti">${icon(t.icon)}</span><span><b>${esc(t.name)}</b><span>${esc(t.desc)}</span></span></a>`;
    const groups = (cfg.tools || []).map((g) => (g.items ? g : { title: '', items: [g] }));
    $('tlinks').innerHTML = groups.map((g) => `<div class="tgroup">${g.title ? `<h4>${esc(g.title)}</h4>` : ''}<div class="tlinks">${g.items.map(link).join('')}</div></div>`).join('');
  }
  // gematria (standard count; final letters count like regular letters)
  const GV = { 'א': 1, 'ב': 2, 'ג': 3, 'ד': 4, 'ה': 5, 'ו': 6, 'ז': 7, 'ח': 8, 'ט': 9, 'י': 10, 'כ': 20, 'ך': 20, 'ל': 30, 'מ': 40, 'ם': 40, 'נ': 50, 'ן': 50, 'ס': 60, 'ע': 70, 'פ': 80, 'ף': 80, 'צ': 90, 'ץ': 90, 'ק': 100, 'ר': 200, 'ש': 300, 'ת': 400 };
  $('gin').addEventListener('input', () => {
    const v = [...$('gin').value].reduce((a, ch) => a + (GV[ch] || 0), 0);
    $('gnum').textContent = v.toLocaleString('en-US');
    $('gnote').textContent = /[A-Za-z]/.test($('gin').value) ? 'Type in Hebrew letters (switch your keyboard to Hebrew)' : 'Standard count (mispar hechrachi)';
  });
  // Hebrew date of any day, with the parsha of that week
  function hebDate() {
    if (!window.hebcal) { window.addEventListener('load', hebDate, { once: true }); return; }
    const hc = window.hebcal; const v = $('hdin').value || localKey(new Date());
    if (!$('hdin').value) $('hdin').value = v;
    const [y, m, d] = v.split('-').map(Number);
    const h = new hc.HDate(new Date(y, m - 1, d));
    $('hdhe').textContent = h.renderGematriya();
    $('hden').textContent = h.render('en').replace(/(\d+)(st|nd|rd|th) of /, '$1 ');
    const ev = hc.HebrewCalendar.calendar({ start: h, end: new hc.HDate(h.abs() + 6), sedrot: true, noHolidays: true });
    $('hdpar').textContent = ev.length ? 'That week: ' + parshas(ev[0].render('en')) : '';
  }
  $('hdin').addEventListener('change', hebDate);
  // learning timer
  let tRun = null, tSaved = 0;
  const tToday = () => localKey(new Date());
  const learned = (d) => (window.Shteig ? window.Shteig.learnedOn(d) : (store.get('shteig-learned', {})[d] || 0));
  const addLearned = (sec) => { if (sec < 1) return; if (window.Shteig) window.Shteig.addLearned(tToday(), sec); else { const o = store.get('shteig-learned', {}); o[tToday()] = (o[tToday()] || 0) + sec; store.set('shteig-learned', o); } };
  const flush = () => { if (!tRun) return; const now = Date.now(); addLearned((now - tRun) / 1000); tRun = now; };
  function tPaint() {
    const sec = learned(tToday()) + (tRun ? (Date.now() - tRun) / 1000 : 0);
    const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s2 = Math.floor(sec) % 60;
    $('tclock').textContent = `${h}:${String(m).padStart(2, '0')}:${String(s2).padStart(2, '0')}`;
    $('tstart').textContent = tRun ? 'Pause' : sec > 0 ? 'Keep learning' : 'Start learning';
    const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d; });
    const mins = days.map((d) => Math.round((learned(localKey(d)) + (tRun && localKey(d) === tToday() ? (Date.now() - tRun) / 1000 : 0)) / 60));
    const max = Math.max(30, ...mins);
    $('tweek').innerHTML = days.map((d, i) => `<div class="tday${i === 6 ? ' today' : ''}"><i style="height:${Math.max(4, (mins[i] / max) * 100)}%"></i><span>${'SMTWTFS'[d.getDay()]}</span><em>${mins[i] ? mins[i] + 'm' : ''}</em></div>`).join('');
  }
  $('tstart').onclick = () => { if (tRun) { flush(); tRun = null; } else tRun = Date.now(); tPaint(); };
  $('treset').onclick = () => { if (tRun) tRun = null; if (window.Shteig) window.Shteig.addLearned(tToday(), -learned(tToday())); else { const o = store.get('shteig-learned', {}); delete o[tToday()]; store.set('shteig-learned', o); } tPaint(); };
  setInterval(() => { if (tRun) tPaint(); }, 1000);
  setInterval(flush, 5 * 60000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  window.addEventListener('pagehide', flush);

  /* ---------- My Shteig ---------- */
  function mine() {
    const S = window.Shteig; const box = $('mine');
    if (!S) { box.hidden = true; return; }
    const P = S.profile, u = S.user;
    const savedList = Object.entries(P.saved).sort((a, b) => (b[1].at || 0) - (a[1].at || 0));
    box.hidden = !(u || P.programs.length || P.follows.length || savedList.length);
    if (box.hidden) return;
    $('minetitle').textContent = u ? `Welcome back${u.first ? ', ' + u.first : ''}` : 'My Shteig';
    $('minesub').textContent = u ? 'Your learning, your rabbanim and your saved shiurim, on every device.' : S.enabled ? 'Saved on this device. Sign in with Google to keep it on every device.' : 'Saved on this device.';
    const td = data.today?.days?.[localKey(new Date())];
    const all = td ? td.groups.flatMap((g) => g.items) : [];
    const progs = P.programs.map((id) => all.find((x) => x.id === id)).filter(Boolean);
    const doneN = progs.filter((x) => S.isDone(x.id)).length;
    $('mylearnhead').textContent = progs.length ? `My learning today · ${doneN} of ${progs.length} done` : 'My learning today';
    $('mylearn').innerHTML = progs.length ? progs.map((x) => `<div class="mprog${S.isDone(x.id) ? ' done' : ''}"><button class="check" data-done="${esc(x.id)}" aria-pressed="${S.isDone(x.id)}" aria-label="Mark ${esc(x.label)} done">✓</button><a href="${esc(safe(x.url))}" target="_blank" rel="noopener"><span>${esc(x.label)}</span><b dir="auto">${esc(tidy(x.title))}</b></a></div>`).join('')
      : '<p class="empty">Open “Today\'s learning” and tap ★ next to the programs you learn.</p>';
    const fv = data.videos.filter((v) => P.follows.includes(who(v))).slice(0, 10);
    const fe = data.episodes.filter((e) => P.follows.includes(e.show)).slice(0, 6);
    $('myfollow').innerHTML = fv.length || fe.length ? fv.map(vcard).join('') + fe.map(epcard).join('') : `<p class="empty">${P.follows.length ? 'New shiurim from the rabbanim and shows you follow will appear here.' : 'Tap “+ Follow” next to a rav, singer or podcast.'}</p>`;
    $('mysaved').innerHTML = savedList.length ? savedList.map(([k, it]) => it.type === 'video' ? vcard({ id: it.id, title: it.title, channel: it.by }) : it.type === 'episode' ? epcard(data.episodes.find((e) => e.audio === it.audio) || { ...it, published: '' }) : '').join('') : '<p class="empty">Tap ♥ on any shiur, song or episode to save it here.</p>';
  }

  function acct() {
    const S = window.Shteig, el = $('acct');
    if (!S) { el.innerHTML = ''; return; }
    const u = S.user;
    el.innerHTML = u ? `<button class="avatar" id="acctbtn" aria-label="My account">${u.photo ? `<img src="${esc(safe(u.photo))}" alt="" referrerpolicy="no-referrer">` : esc((u.first || '?')[0])}</button>`
      : `<button class="signin" id="acctbtn"><svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg><span>Sign in</span></button>`;
    $('acctbtn').onclick = openModal;
  }
  function openModal() {
    const S = window.Shteig, u = S.user, m = $('modal');
    $('mbody').innerHTML = u
      ? `<div class="who">${u.photo ? `<img src="${esc(safe(u.photo))}" alt="" referrerpolicy="no-referrer">` : ''}<div><b>${esc(u.name)}</b><span>${esc(u.email)}</span></div></div><div class="mbtns"><a class="mbtn main" href="#mine" id="mgo">My Shteig</a><button class="mbtn" id="mout">Sign out</button></div>`
      : `<h2>Make Shteig yours</h2><p>Sign in to save shiurim and songs, follow your favorite rabbanim, singers and podcasts, and keep track of your daily learning on every device.</p>${S.enabled ? `<button class="gbtn" id="mgoogle">${$('acctbtn').querySelector('svg').outerHTML}<span>Continue with Google</span></button><p class="fine2">We only use your name and photo to show that you're signed in.</p>` : `<p class="fine2">Google sign-in is coming soon. Until then, everything you save stays on this device.</p><div class="mbtns"><button class="mbtn main" id="mok">Got it</button></div>`}`;
    m.hidden = false;
    const close = () => { m.hidden = true; };
    if ($('mgoogle')) $('mgoogle').onclick = async () => { try { await S.signIn(); close(); } catch (e) { $('mbody').insertAdjacentHTML('beforeend', '<p class="fine2">Sign-in didn\'t finish. Please try again.</p>'); } };
    if ($('mout')) $('mout').onclick = async () => { await S.signOut(); close(); };
    if ($('mgo')) $('mgo').onclick = close;
    if ($('mok')) $('mok').onclick = close;
    $('mclose').onclick = close;
    m.onclick = (e) => { if (e.target === m) close(); };
  }
  function syncMarks() {
    const S = window.Shteig; if (!S) return;
    document.querySelectorAll('[data-save]').forEach((b) => { const on = S.isSaved(b.dataset.save); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Saved' : 'Save'); });
    document.querySelectorAll('[data-follow]').forEach((b) => { const on = S.follows(b.dataset.follow); b.setAttribute('aria-pressed', on); b.textContent = on ? 'Following' : '+ Follow'; });
    document.querySelectorAll('[data-prog]').forEach((b) => b.setAttribute('aria-pressed', S.hasProgram(b.dataset.prog)));
  }
  document.addEventListener('click', (e) => {
    const S = window.Shteig; if (!S) return;
    const sv = e.target.closest('[data-save]'), fo = e.target.closest('[data-follow]'), pr = e.target.closest('[data-prog]'), dn = e.target.closest('[data-done]');
    if (sv) { e.preventDefault(); S.toggleSave(sv.dataset.save, ITEMS.get(sv.dataset.save) || {}); }
    else if (fo) { e.preventDefault(); S.toggleFollow(fo.dataset.follow); }
    else if (pr) { e.preventDefault(); S.toggleProgram(pr.dataset.prog); }
    else if (dn) { e.preventDefault(); S.toggleDone(dn.dataset.done); }
  });
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-ep]'); if (b) playEp(data.episodes.find((x) => x.audio === b.dataset.ep)); });
  if (window.Shteig) window.Shteig.onChange(() => { syncMarks(); mine(); acct(); learning(); zmanim(); tPaint(); });

  function chrome() {
    $('nav').innerHTML = cfg.sections.filter((s) => s.nav !== false).map((s) => `<a href="#${esc(s.id)}">${esc(s.nav || s.name)}</a>`).join('') + '<a class="nav-kids" href="kids.html">4Kids</a>';
    $('fcols').innerHTML = cfg.sections.filter((s) => s.nav !== false).map((s) => `<div><h4>${esc(s.name)}</h4><a href="#${esc(s.id)}">${esc(s.blurb)}</a></div>`).join('');
    $('updated').textContent = '';
  }

  /* ---------- search ---------- */
  function search(q) {
    const t = q.trim().toLowerCase();
    $('main').hidden = !!t; $('results').hidden = !t;
    if (!t) return;
    const has = (...xs) => xs.join(' ').toLowerCase().includes(t);
    const v = [...data.videos, ...cfg.featured.songs.map((s) => ({ ...s, channel: s.artist })), ...cfg.featured.talks.map((s) => ({ ...s, channel: s.speaker }))].filter((x) => has(x.title, x.channel)).slice(0, 12);
    const e = data.episodes.filter((x) => has(x.title, x.show, x.host, x.topic)).slice(0, 12);
    const a = data.articles.filter((x) => has(x.title, x.summary, x.source)).slice(0, 20);
    const p = data.products.filter((x) => has(x.title, x.vendor, x.store)).slice(0, 12);
    const pr = (data.print || []).filter((x) => x.issues?.length && has(x.name, x.by, x.issues[0].title)).slice(0, 12);
    $('rhead').textContent = `Results for “${q.trim()}”`;
    let h = '';
    if (v.length) h += `<h3 class="sub">Videos</h3><div class="vgrid">${v.map(vcard).join('')}</div>`;
    if (e.length) h += `<h3 class="sub">Podcast episodes</h3><div class="pgrid">${e.map(epcard).join('')}</div>`;
    if (a.length) h += `<h3 class="sub">Articles and shiurim</h3><ol class="alist">${a.map(listItem).join('')}</ol>`;
    if (pr.length) h += `<h3 class="sub">Torah in print</h3><div class="pmore">${pr.map((x) => `<div class="pitem"><div><strong dir="auto">${esc(x.name)}</strong><em dir="auto">${esc(x.issues[0].title)}</em></div><a class="read sm" href="${esc(safe(x.issues[0].url))}" target="_blank" rel="noopener">Read PDF</a></div>`).join('')}</div>`;
    if (p.length) h += `<h3 class="sub">Seforim</h3><div class="rail books">${p.map((x) => `<a class="book" href="${esc(safe(x.link))}" target="_blank" rel="noopener"><span class="cover"><img src="${esc(safe(x.image))}" alt=""></span><h3 dir="auto">${esc(x.title)}</h3><span class="st">${esc(x.store)}</span></a>`).join('')}</div>`;
    $('rbody').innerHTML = h || '<p class="empty">Nothing matches yet. Try a rav, a singer, a sefer or a topic.</p>';
  }
  let st;
  $('q').addEventListener('input', () => { clearTimeout(st); st = setTimeout(() => search($('q').value), 160); });
  $('sform').addEventListener('submit', (e) => { e.preventDefault(); search($('q').value); window.scrollTo({ top: $('results').offsetTop - 70 }); });
  $('rclear').onclick = () => { $('q').value = ''; search(''); };

  /* ---------- load + refresh ---------- */
  // hide any video listed in hideVideos (sources.json), everywhere on the page
  function applyHidden() {
    const L = cfg.hideVideos || []; if (!L.length) return;
    const ids = new Set(), words = [];
    for (const raw of L) { const t = String(raw).trim(); if (!t) continue; const m = /(?:v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/.exec(t); if (m) ids.add(m[1]); else if (/^[\w-]{11}$/.test(t)) ids.add(t); else words.push(t.toLowerCase()); }
    const hid = (v) => v && (ids.has(v.id) || words.some((w) => `${v.title || ''} ${v.speaker || ''} ${v.channel || ''}`.toLowerCase().includes(w)));
    data.videos = (data.videos || []).filter((v) => !hid(v));
    if (cfg.featured) for (const k of ['talks', 'songs']) if (Array.isArray(cfg.featured[k])) cfg.featured[k] = cfg.featured[k].filter((v) => !hid(v));
    if (cfg.torahanytime && Array.isArray(cfg.torahanytime.best)) cfg.torahanytime.best = cfg.torahanytime.best.filter((v) => !hid(v));
    if (cfg.biderman && Array.isArray(cfg.biderman.fallback)) cfg.biderman.fallback = cfg.biderman.fallback.filter((v) => !hid(v));
  }

  function renderAll() {
    applyHidden();
    SHOWN.clear(); chrome(); acct(); hero(); biderman(); learning(); shiurim(); podcasts(); printSection(); music(); inspiration(); hebrew(); seforim(); paths(); toolLinks(); directory(); mine(); zmanim(); hebDate(); tPaint(); strips(); apPaint(); watchVideos();
    if ($('q').value) search($('q').value);
    seen = new Set([...data.videos.map((v) => v.id), ...data.articles.map((a) => a.link), ...data.episodes.map((e) => e.audio)]);
  }
  async function load(u) { const r = await fetch(u + '?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error(r.status); return r.json(); }
  async function refresh() {
    try {
      const next = await load('data/shteig.json');
      if (next.generated === data.generated) return;
      const n = [...(next.videos || []).map((v) => v.id), ...(next.articles || []).map((a) => a.link), ...(next.episodes || []).map((e) => e.audio)].filter((k) => !seen.has(k)).length;
      if (!n) { data = next; chrome(); return; }
      pending = next;
      $('newpill').textContent = `↑ ${n} new ${n === 1 ? 'item' : 'items'} to explore`;
      $('newpill').hidden = false;
    } catch (e) { /* offline */ }
  }
  $('newpill').onclick = () => { if (pending) { data = pending; pending = null; renderAll(); } $('newpill').hidden = true; window.scrollTo({ top: 0, behavior: 'smooth' }); };
  setInterval(() => { document.querySelectorAll('time[data-t]').forEach((el) => { el.textContent = ago(el.dataset.t); }); }, 60000);

  (async () => {
    drawClimb();
    try { cfg = await load('config/sources.json'); } catch (e) { console.error('Could not load sources', e); }
    try { data = await load('data/shteig.json'); } catch (e) { /* first run: show curated content */ }
    for (const k of ['articles', 'videos', 'episodes', 'products', 'status']) data[k] = data[k] || [];
    renderAll();
    setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  })();
})();
