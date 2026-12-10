/* Shteig4Kids: this week's parsha story, every parsha in order, and story time from TorahAnytime */
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safe = (u) => (/^https:\/\//.test(String(u)) ? u : '#');
  const vidOk = (id) => /^[\w-]{11}$/.test(String(id || ''));
  const COLORS = ['var(--b0)', 'var(--b1)', 'var(--b2)', 'var(--b3)', 'var(--b4)'];
  const thumb = (id, size) => `https://i.ytimg.com/vi/${id}/${size}.jpg`;
  const img = (id, big) => `<img src="${thumb(id, big ? 'maxresdefault' : 'mqdefault')}" data-fb="${thumb(id, 'hqdefault')}" onload="if(this.naturalWidth<200&&this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb=''}" onerror="if(this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb=''}" alt="" loading="lazy">`;
  const frame = (id) => `<iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}?autoplay=1&rel=0&modestbranding=1&playsinline=1" title="Parsha story video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
  const load = async (u) => { const r = await fetch(u + '?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error(r.status); return r.json(); };

  let cards = [], books = [], nowIdx = -1, modalIdx = -1, cfg = {}, data = {};

  function steps(curBook) {
    // five steps, one for each Chumash, climbing to the right; the ball sits on this week's sefer
    const w = window.innerWidth < 700 ? 600 : 1200, n = 5, sw = w / n, fs = w < 1200 ? 22 : 26;
    $('ksteps').setAttribute('viewBox', `0 0 ${w} 170`);
    let s = '';
    books.forEach((b, i) => {
      const h = 46 + i * 24, x = i * sw, y = 170 - h;
      s += `<rect x="${x}" y="${y}" width="${sw + 1}" height="${h}" fill="${COLORS[i]}"/><rect x="${x}" y="${y}" width="${sw + 1}" height="8" fill="#fff" opacity=".28"/>`;
      s += `<text x="${x + sw / 2}" y="${y + 38}" text-anchor="middle" font-family="Rubik,sans-serif" font-weight="700" font-size="${fs}" fill="#fff">${esc(b.he)}</text>`;
    });
    const i = Math.max(0, curBook), h = 46 + i * 24, cx = i * sw + sw / 2, cy = 170 - h - 26;
    s += `<circle cx="${cx}" cy="${cy}" r="22" fill="#ffc531"/><circle cx="${cx - 7}" cy="${cy - 7}" r="7" fill="#fff" opacity=".6"/>`;
    [[80, 30], [300, 18], [520, 42], [760, 14], [1010, 26], [1150, 60]].filter(([x]) => x < w - 20).forEach(([x, y], k) => { s += `<path d="M${x} ${y - 9}l2.6 6.4 6.4 2.6-6.4 2.6-2.6 6.4-2.6-6.4-6.4-2.6 6.4-2.6z" fill="#fff" opacity="${k % 2 ? .7 : .95}"/>`; });
    $('ksteps').innerHTML = s;
  }
  let lastW = 0, rT = 0;
  window.addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => { const wide = window.innerWidth < 700; if (wide !== lastW) { lastW = wide; const c = cards[nowIdx]; steps(c ? books.findIndex((b) => b.en === c.book) : 0); } }, 200); });

  function hero() {
    const c = cards[nowIdx];
    if (!c) { $('kpar').textContent = 'Parsha stories'; $('kplaybig').hidden = true; steps(0); return; }
    $('kpar').textContent = 'Parshas ' + c.en;
    $('kparhe').textContent = 'פרשת ' + c.he;
    steps(books.findIndex((b) => b.en === c.book));
    const playable = vidOk(c.id);
    $('kscreen').innerHTML = playable ? `<button class="k-vid" id="kherovid" aria-label="Play the story of Parshas ${esc(c.en)}">${img(c.id, true)}</button>` : `<a class="k-vid" href="https://torahanytime.com/kids" target="_blank" rel="noopener" aria-label="StoryAnytime Kids"><span style="position:absolute;inset:0;display:grid;place-items:center;color:#fff;font-weight:900;font-size:20px;text-align:center;padding:20px">This week's story is coming soon.<br>Find more on StoryAnytime Kids ›</span></a>`;
    $('kcap').textContent = playable ? `${cfg.kids.parshaStory.name} · ${cfg.kids.parshaStory.by}` : '';
    $('kplaybig').hidden = !playable;
    const go = () => { $('kscreen').innerHTML = frame(c.id); };
    $('kplaybig').onclick = go;
    const hv = $('kherovid'); if (hv) hv.onclick = go;
  }

  function grid(filter) {
    const html = books.map((b, bi) => {
      if (filter >= 0 && filter !== bi) return '';
      const list = cards.map((c, i) => [c, i]).filter(([c]) => c.book === b.en);
      return `<div class="k-book" style="--c:${COLORS[bi]}"><h3><i></i>Sefer ${esc(b.en)} <span lang="he" dir="rtl">${esc(b.he)}</span></h3><div class="k-cards">${list.map(([c, i]) => card(c, i)).join('')}</div></div>`;
    }).join('');
    $('kgrid').innerHTML = html;
  }
  function card(c, i) {
    const now = i === nowIdx ? ' now' : '';
    const flag = i === nowIdx ? '<span class="flag">This week</span>' : '';
    if (!vidOk(c.id)) return `<a class="k-card soon${now}" href="https://torahanytime.com/kids" target="_blank" rel="noopener"><span class="th"><span class="num">${i + 1}</span><em>Not in the series yet</em>${flag}</span><span class="nm"><b>${esc(c.en)}</b><span lang="he" dir="rtl">${esc(c.he)}</span></span></a>`;
    return `<button class="k-card${now}" data-i="${i}" aria-label="Watch the story of Parshas ${esc(c.en)}"><span class="th">${img(c.id)}<span class="num">${i + 1}</span><span class="pl"></span>${flag}</span><span class="nm"><b>${esc(c.en)}</b><span lang="he" dir="rtl">${esc(c.he)}</span></span></button>`;
  }
  function tabs() {
    const all = `<button role="tab" aria-selected="true" data-b="-1">All</button>`;
    $('ktabs').innerHTML = all + books.map((b, i) => `<button role="tab" aria-selected="false" data-b="${i}" style="--c:${COLORS[i]}">${esc(b.en)} <span lang="he">${esc(b.he)}</span></button>`).join('');
    $('ktabs').onclick = (e) => {
      const t = e.target.closest('button'); if (!t) return;
      $('ktabs').querySelectorAll('button').forEach((x) => x.setAttribute('aria-selected', x === t));
      grid(+t.dataset.b);
    };
  }

  // player window with previous / next parsha
  const playable = () => cards.map((c, i) => (vidOk(c.id) ? i : -1)).filter((i) => i >= 0);
  function openModal(i) {
    const c = cards[i]; if (!c || !vidOk(c.id)) return;
    modalIdx = i;
    $('kmtitle').innerHTML = `Parshas ${esc(c.en)} <span lang="he" dir="rtl">${esc(c.he)}</span>`;
    $('kmscreen').innerHTML = frame(c.id);
    const p = playable(), k = p.indexOf(i);
    const prev = p[k - 1], next = p[k + 1];
    $('kmprev').disabled = prev == null; $('kmnext').disabled = next == null;
    $('kmprev').querySelector('span').textContent = prev != null ? cards[prev].en : '';
    $('kmnext').querySelector('span').textContent = next != null ? cards[next].en : '';
    $('kmprev').onclick = () => openModal(prev); $('kmnext').onclick = () => openModal(next);
    if ($('kmodal').hidden) { $('kmodal').hidden = false; document.body.style.overflow = 'hidden'; $('kmclose').focus(); }
  }
  function closeModal() { $('kmodal').hidden = true; $('kmscreen').innerHTML = ''; document.body.style.overflow = ''; const b = document.querySelector(`.k-card[data-i="${modalIdx}"]`); if (b) b.focus(); }
  $('kmclose').onclick = closeModal;
  $('kmodal').addEventListener('click', (e) => { if (e.target === $('kmodal')) closeModal(); });
  document.addEventListener('keydown', (e) => { if (!$('kmodal').hidden && e.key === 'Escape') closeModal(); });
  $('kgrid').addEventListener('click', (e) => { const b = e.target.closest('button.k-card'); if (b) openModal(+b.dataset.i); });

  function stories(holiday) {
    const k = cfg.kids, idxOf = (name) => cards.findIndex((c) => c.keys.includes(name));
    const label = (s) => {
      if (!s.parsha) return s.tag;
      const i = idxOf(s.parsha);
      if (i === nowIdx) return 'This week';
      if (nowIdx >= 0 && i === nowIdx + 1) return 'Next week';
      return i >= 0 ? 'Parshas ' + cards[i].en : 'Parsha';
    };
    const card = (s, n) => `<a class="k-story" href="${esc(safe(s.url))}" target="_blank" rel="noopener" style="--c:${COLORS[n % 5]}"><span class="tag">${esc(label(s))}</span><h3>${esc(s.title)}</h3><span class="by">${esc(s.speaker)}</span><span class="go">Listen on TorahAnytime ↗</span></a>`;
    const rank = (s) => { const l = label(s); return l === 'This week' ? 0 : l === 'Next week' ? 1 : 2; };
    const regular = k.storytime.filter((s) => !s.when).sort((a, b) => rank(a) - rank(b));
    $('kstories').innerHTML = regular.map(card).join('');
    const hol = holiday ? k.storytime.filter((s) => s.when && holiday.includes(s.when)) : [];
    $('kholiday').hidden = !hol.length;
    if (hol.length) { $('kholtitle').textContent = `${hol[0].when} stories`; $('kholgrid').innerHTML = hol.map((s, n) => card(s, n + 1)).join(''); }
    $('kmore').innerHTML = k.more.map((m) => `<a href="${esc(safe(m.url))}" target="_blank" rel="noopener"><b>${esc(m.name)}</b><span>${esc(m.desc)}</span></a>`).join('');
  }

  (async () => {
    try { cfg = await load('config/sources.json'); } catch (e) { console.error('Could not load sources', e); return; }
    try { data = await load('data/shteig.json'); } catch (e) { data = {}; }
    const k = cfg.kids; books = k.books;
    const found = (data.kids && data.kids.found) || {};
    cards = k.parshiyos.map((p) => ({ ...p, id: (found[p.keys[0]] && found[p.keys[0]].id) || p.id }));
    const key = new Date().toLocaleDateString('en-CA');
    const day = data.today && data.today.days && data.today.days[key];
    if (day && day.parsha) {
      const first = String(day.parsha.en).replace(/^Parashat\s+/, '').split('-')[0].trim();
      nowIdx = cards.findIndex((c) => c.keys.includes(first));
      const d = new Date(), dn = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Shabbos'][d.getDay()];
      $('kweekday').textContent = `${dn} · This week's parsha`;
    }
    const holiday = day && day.holidays ? day.holidays.map((h) => h.en).join(' ') : '';
    $('ksrc').innerHTML = `Stories by <a href="${esc(safe(k.parshaStory.playlistUrl))}" target="_blank" rel="noopener">${esc(k.parshaStory.by)}</a>`;
    hero(); tabs(); grid(-1); stories(holiday);
  })();
})();
