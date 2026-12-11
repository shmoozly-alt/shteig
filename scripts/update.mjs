// Shteig hourly updater.
// Collects new articles (RSS), YouTube videos, podcast episodes, new seforim (Shopify stores)
// and today's Jewish calendar, and writes data/shteig.json for the website.
// Run: node scripts/update.mjs
// Env: SITE_URL (live site, to keep items from sources that fail this run), OUT_DIR (default "data"),
//      SOURCES (default "config/sources.json").

import { XMLParser } from 'fast-xml-parser';
import fs from 'node:fs/promises';
import path from 'node:path';
import { HDate, DailyLearning, HebrewCalendar, flags } from '@hebcal/core';
import '@hebcal/learning';
import { getLeyningForParshaHaShavua } from '@hebcal/leyning';

const OUT_DIR = process.env.OUT_DIR || 'data';
const SOURCES = process.env.SOURCES || 'config/sources.json';
const SITE_URL = (process.env.SITE_URL || '').replace(/\/?$/, '/');
const ITUNES = process.env.ITUNES_URL || 'https://itunes.apple.com';
const YT = process.env.YOUTUBE_FEEDS || 'https://www.youtube.com/feeds/videos.xml?channel_id=';
const HEBCAL = process.env.HEBCAL_URL || 'https://www.hebcal.com';
const UA = 'Mozilla/5.0 (compatible; ShteigBot/1.0; RSS reader)';
const MAX_AGE_DAYS = 21;

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#text', processEntities: true, htmlEntities: true, trimValues: true });
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const txt = (x) => { if (x == null) return ''; if (Array.isArray(x)) return txt(x[0]); if (typeof x === 'object') return String(x['#text'] ?? ''); return String(x); };
const decode = (s) => String(s)
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const clean = (s) => decode(String(s).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const abs = (u, base) => { try { const x = new URL(decode(u), base); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
const iso = (d) => { const t = Date.parse(d); return Number.isFinite(t) ? new Date(t).toISOString() : null; };
const fresh = (d) => d && Date.parse(d) > Date.now() - MAX_AGE_DAYS * 864e5 && Date.parse(d) < Date.now() + 36e5;

async function get(url, { timeout = 15000, max = 4_000_000, json = false } = {}) {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: json ? 'application/json' : 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.8, */*;q=0.5' }, redirect: 'follow', signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.text()).slice(0, max);
  return { body, url: res.url || url };
}
async function pool(list, n, fn) {
  const out = new Array(list.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k], k); } }));
  return out;
}

/* ---------- RSS / Atom ---------- */
function parseFeed(xml, base) {
  if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(xml.slice(0, 3000))) return null;
  const doc = parser.parse(xml);
  const atom = !!doc.feed;
  const raw = doc.rss ? arr(doc.rss.channel?.item) : doc['rdf:RDF'] ? arr(doc['rdf:RDF'].item) : atom ? arr(doc.feed.entry) : null;
  if (!raw) return null;
  const chanImg = doc.rss?.channel?.['itunes:image']?.['@href'] || txt(doc.rss?.channel?.image?.url) || '';
  return raw.map((it) => {
    let link = '';
    if (atom) { const ls = arr(it.link); const alt = ls.find((l) => !l['@rel'] || l['@rel'] === 'alternate') || ls[0]; link = alt?.['@href'] || txt(alt); }
    else link = txt(it.link) || (it.guid && it.guid['@isPermaLink'] !== 'false' ? txt(it.guid) : '');
    const html = txt(it['content:encoded']) || txt(it.content) || txt(it.description) || txt(it.summary) || txt(it['media:group']?.['media:description']);
    let image = '';
    const media = [...arr(it['media:content']), ...arr(it['media:group']?.['media:content'])];
    const m = media.find((c) => c['@medium'] === 'image' || /^image\//.test(c['@type'] || '')) || media.find((c) => /\.(jpe?g|png|webp|gif)(\?|$)/i.test(c['@url'] || ''));
    if (m) image = m['@url'];
    if (!image) image = arr(it['media:thumbnail'])[0]?.['@url'] || arr(it['media:group']?.['media:thumbnail'])[0]?.['@url'] || it['itunes:image']?.['@href'] || '';
    const encs = arr(it.enclosure);
    if (!image) { const e = encs.find((x) => /^image\//.test(x['@type'] || '')); if (e) image = e['@url']; }
    if (!image) { const im = /<img[^>]+src=["']([^"']+)["']/i.exec(html); if (im) image = im[1]; }
    const audio = encs.find((x) => /^audio\//.test(x['@type'] || '') || /\.(mp3|m4a)(\?|$)/i.test(x['@url'] || ''));
    return {
      title: clean(txt(it.title)),
      link: abs(link, base),
      published: iso(txt(it.pubDate) || txt(it['dc:date']) || txt(it.published) || txt(it.updated)),
      image: image ? abs(image, base) : '',
      summary: clean(html).slice(0, 260),
      videoId: txt(it['yt:videoId']) || '',
      audio: audio ? abs(audio['@url'], base) : '',
      duration: txt(it['itunes:duration']) || '',
      chanImg,
    };
  }).filter((x) => x.title && x.link);
}
function discover(html, base) {
  const found = []; const re = /<link\b[^>]*>/gi; let m;
  while ((m = re.exec(html))) {
    const tag = m[0];
    if (!/rel=["']?alternate/i.test(tag) || !/application\/(rss|atom)\+xml/i.test(tag)) continue;
    const href = /href=["']([^"']+)["']/i.exec(tag)?.[1];
    if (href && !/comment/i.test(href)) found.push(abs(href, base));
  }
  return found.filter(Boolean);
}
async function feedFor(site, known) {
  const tried = new Set();
  const attempt = async (u) => {
    if (!u || tried.has(u)) return null; tried.add(u);
    try { const { body, url } = await get(u); const items = parseFeed(body, url); return items && items.length ? { items, feed: url } : null; } catch { return null; }
  };
  for (const f of [known, ...(site.feeds || [])]) { const r = await attempt(f); if (r) return r; }
  try { const { body, url } = await get(site.url, { max: 800_000 }); for (const f of discover(body, url)) { const r = await attempt(f); if (r) return r; } } catch { /* continue */ }
  const root = site.url.replace(/\/$/, '');
  for (const p of ['/feed/', '/rss', '/rss.xml', '/feed.xml', '/feed']) { const r = await attempt(root + p); if (r) return r; }
  throw new Error('No working RSS feed found');
}
async function ogImage(url) {
  try {
    const { body, url: final } = await get(url, { timeout: 10000, max: 400_000 });
    const m = /<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*>/i.exec(body);
    const c = m && /content=["']([^"']+)["']/i.exec(m[0]);
    return c ? abs(c[1], final) : '';
  } catch { return ''; }
}

/* ---------- main ---------- */
async function main() {
  const cfg = JSON.parse(await fs.readFile(SOURCES, 'utf8'));
  let prev = {};
  if (SITE_URL !== '/') { try { prev = JSON.parse((await get(SITE_URL + 'data/shteig.json', { timeout: 10000 })).body); } catch { console.log('No previous data (fine on the first run).'); } }
  const prevStatus = new Map(arr(prev.status).map((s) => [s.key, s]));
  const keep = (list, key) => arr(prev[list]).filter((x) => x.key === key && fresh(x.published));
  const status = [];
  const log = (ok, kind, name, msg) => console.log(`${ok ? 'OK  ' : 'FAIL'} ${kind.padEnd(8)} ${name.padEnd(36)} ${msg}`);

  // 1) Articles from RSS sites
  const articleSites = cfg.sites.filter((s) => s.feed);
  const articles = (await pool(articleSites, 6, async (site) => {
    const key = 'site:' + site.url;
    try {
      const { items, feed } = await feedFor(site, prevStatus.get(key)?.feed);
      const out = items.filter((x) => !x.published || fresh(x.published)).slice(0, 12).map((x) => ({
        key, title: x.title, link: x.link, image: x.image, summary: x.summary,
        published: x.published || new Date().toISOString(), source: site.name, section: site.section, lang: site.lang || '',
      }));
      status.push({ key, kind: 'site', name: site.name, ok: true, count: out.length, feed }); log(true, 'site', site.name, `${out.length} items`);
      return out;
    } catch (e) {
      const k = keep('articles', key); status.push({ key, kind: 'site', name: site.name, ok: false, count: k.length, error: e.message, feed: prevStatus.get(key)?.feed });
      log(false, 'site', site.name, e.message); return k;
    }
  })).flat();

  const isHidden = hiddenMatcher(cfg.hideVideos);
  // 2) YouTube channels (public channel feeds, no API key needed)
  const videos = (await pool(cfg.youtube, 6, async (ch) => {
    const key = 'yt:' + ch.id;
    try {
      const { body, url } = await get(YT + ch.id);
      const items = parseFeed(body, url) || [];
      const out = items.filter((x) => x.videoId && !/\/shorts\//.test(x.link)).slice(0, 12).map((x) => {
        let title = x.title, speaker = '';
        const m = /^(.*?)\s+-\s+((?:R\.|Rabbi|Rav|Rebbetzin|Mrs\.|Dr\.|Mr\.)\s*[^-]+?)\s+-\s+TorahAnytime(?:\.com)?\s*$/i.exec(x.title);
        if (m) { title = m[1]; speaker = m[2].replace(/^R\.\s*/, "R' "); }
        return { key, id: x.videoId, title, speaker, published: x.published, channel: ch.name, section: ch.section, summary: x.summary.slice(0, 180) };
      }).filter((v) => !isHidden(v));
      status.push({ key, kind: 'youtube', name: ch.name, ok: true, count: out.length }); log(true, 'youtube', ch.name, `${out.length} videos`);
      return out;
    } catch (e) {
      const k = keep('videos', key); status.push({ key, kind: 'youtube', name: ch.name, ok: false, count: k.length, error: e.message });
      log(false, 'youtube', ch.name, e.message); return k;
    }
  })).flat();

  // 3) Podcasts: look up each show's feed on Apple Podcasts (one call), then read the feeds
  const lookup = new Map();
  try {
    const ids = cfg.podcasts.map((p) => p.apple).join(',');
    const { body } = await get(`${ITUNES}/lookup?id=${ids}&entity=podcast`, { json: true });
    for (const r of JSON.parse(body).results || []) lookup.set(String(r.collectionId), r);
  } catch (e) { console.log('Apple Podcasts lookup failed: ' + e.message); }
  const episodes = (await pool(cfg.podcasts, 6, async (p) => {
    const key = 'pod:' + p.apple;
    const info = lookup.get(p.apple) || {};
    const feed = info.feedUrl || prevStatus.get(key)?.feed;
    const art = info.artworkUrl600 || prevStatus.get(key)?.art || '';
    try {
      if (!feed) throw new Error('Feed address not found');
      const { body, url } = await get(feed, { max: 8_000_000, timeout: 20000 });
      const items = parseFeed(body, url) || [];
      const ef = cfg.episodeFilter || {};
      const ok = (x) => {
        if (p.filter !== 'torah-only') return true;
        const t = ' ' + (x.title + ' ' + x.summary).toLowerCase() + ' ';
        if ((ef.blockedTitles || []).some((b) => b.toLowerCase() === x.title.toLowerCase())) return false;
        if ((ef.block || []).some((w) => t.includes(w.toLowerCase()))) return false;
        return (ef.require || []).some((w) => t.includes(w.toLowerCase()));
      };
      const out = items.filter((x) => x.audio && ok(x)).slice(0, 4).map((x) => ({
        key, title: x.title, link: x.link, audio: x.audio, duration: x.duration, published: x.published,
        image: x.image || art || x.chanImg, show: p.name, host: p.host, topic: p.topic, apple: `https://podcasts.apple.com/podcast/id${p.apple}`,
      }));
      status.push({ key, kind: 'podcast', name: p.name, ok: true, count: out.length, feed, art }); log(true, 'podcast', p.name, `${out.length} episodes`);
      return out;
    } catch (e) {
      const k = keep('episodes', key); status.push({ key, kind: 'podcast', name: p.name, ok: false, count: k.length, error: e.message, feed, art });
      log(false, 'podcast', p.name, e.message); return k;
    }
  })).flat();

  // 4) Seforim: newest products from stores that run on Shopify (others are shown as links)
  const products = (await pool(cfg.stores, 4, async (st) => {
    const key = 'store:' + st.url;
    try {
      const { body } = await get(st.url.replace(/\/$/, '') + '/products.json?limit=120', { json: true });
      const data = JSON.parse(body);
      if (!Array.isArray(data.products)) throw new Error('Not a Shopify store');
      const out = data.products
        .filter((x) => x.images?.length && x.variants?.length && x.variants.some((v) => v.available !== false))
        .sort((a, b) => String(b.created_at || b.published_at).localeCompare(String(a.created_at || a.published_at)))
        .slice(0, 8)
        .map((x) => ({
          key, title: clean(x.title), image: x.images[0].src, price: x.variants[0].price, vendor: x.vendor || '',
          link: st.url.replace(/\/$/, '') + '/products/' + x.handle + (st.ref ? (st.ref.startsWith('?') ? st.ref : '?' + st.ref) : ''),
          store: st.name, published: x.created_at || x.published_at,
        }));
      status.push({ key, kind: 'store', name: st.name, ok: true, count: out.length }); log(true, 'store', st.name, `${out.length} products`);
      return out;
    } catch (e) {
      status.push({ key, kind: 'store', name: st.name, ok: false, count: 0, error: e.message }); log(false, 'store', st.name, e.message + ' (shown as a link)');
      return arr(prev.products).filter((x) => x.key === key);
    }
  })).flat();

  // 4b) Torah in print: newest parsha sheet / booklet of each publication
  const pr = cfg.print || { featured: [], more: [] };
  const prevPrint = new Map(arr(prev.print).map((x) => [x.key, x]));
  const printList = [...pr.featured.map((x) => ({ ...x, featured: true })), ...pr.more];
  const print = (await pool(printList, 5, async (pub) => {
    const key = 'print:' + pub.url;
    try {
      let issues = [];
      if (pub.kind === 'wellsprings') {
        const { body } = await get(pub.url, { json: true, max: 20_000_000, timeout: 25000 });
        const docs = (JSON.parse(body).documents || []).filter((d) => d.format === 'Regular' && d.sourceUrl);
        for (const lang of ['English', 'Hebrew']) {
          const d = docs.filter((x) => x.language === lang).sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)))[0];
          if (d) issues.push({ title: d.title, url: d.sourceUrl, lang: lang === 'Hebrew' ? 'he' : 'en', date: d.publishedAt });
        }
      } else if (pub.kind === 'pdfpage') {
        const { body, url } = await get(pub.url, { max: 3_000_000 });
        const re = /<a\b[^>]*href=["']([^"']+\.pdf(?:\?[^"']*)?)["'][^>]*>([\s\S]*?)<\/a>/gi; let m;
        while ((m = re.exec(body)) && issues.length < 2) {
          const u = abs(m[1], url); const t = clean(m[2]);
          if (u && !issues.some((i) => i.url === u)) issues.push({ title: t || decodeURIComponent(u.split('/').pop()).replace(/\.pdf.*$/i, '').replace(/[_-]+/g, ' '), url: u });
        }
        issues = issues.slice(0, 1);
      } else {
        const { items } = await feedFor({ url: pub.url }, prevStatus.get(key)?.feed);
        const it = items[0]; if (it) issues.push({ title: it.title, url: it.link, date: it.published });
      }
      if (!issues.length) throw new Error('No issue found');
      const old = prevPrint.get(key);
      for (const i of issues) { i.date = i.date || (old && old.issues?.find((o) => o.url === i.url)?.date) || new Date().toISOString(); }
      status.push({ key, kind: 'print', name: pub.name, ok: true, count: issues.length }); log(true, 'print', pub.name, issues[0].title.slice(0, 50));
      return { key, name: pub.name, he: pub.he || '', by: pub.by || '', lang: pub.lang, featured: !!pub.featured, color: pub.color || '', archive: pub.archive || pub.url, issues };
    } catch (e) {
      status.push({ key, kind: 'print', name: pub.name, ok: false, count: 0, error: e.message }); log(false, 'print', pub.name, e.message);
      const old = prevPrint.get(key);
      return old || { key, name: pub.name, he: pub.he || '', by: pub.by || '', lang: pub.lang, featured: !!pub.featured, color: pub.color || '', archive: pub.archive || pub.url, issues: [] };
    }
  }));

  // 5) Photos for articles without one
  const needs = articles.filter((x) => !x.image).sort((a, b) => b.published.localeCompare(a.published)).slice(0, 30);
  await pool(needs, 6, async (x) => { x.image = await ogImage(x.link); });

  // 6) Today's learning: every daily learning schedule, parsha, Shnayim Mikra and holidays (computed locally)
  let today = prev.today || null;
  try { today = buildLearning(cfg); log(true, 'learning', 'Daily learning schedules', `${Object.keys(today.days).length} days`); }
  catch (e) { log(false, 'learning', 'Daily learning schedules', e.message); }

  // 7) Shteig4Kids: newest episodes of the Weekly Parsha Story playlist, matched to their parsha
  let kids = prev.kids || { found: {} };
  const ps = cfg.kids?.parshaStory;
  if (ps?.playlist) {
    try {
      const { body, url } = await get(YT.replace('channel_id=', 'playlist_id=') + ps.playlist);
      const items = parseFeed(body, url) || [];
      const norm = (t) => String(t).toLowerCase().replace(/[^a-z]/g, '').replace(/ei/g, 'e').replace(/th/g, 't').replace(/(.)\1/g, '$1');
      const found = { ...(kids.found || {}) };
      for (const x of items) {
        const m = /^Para?sh[ai]?t?\s+(.+?)\s*:/i.exec(x.title);
        if (!m || !x.videoId || /\/shorts\//.test(x.link)) continue;
        const first = norm(m[1].split(/\s*-\s*/)[0]);
        const hit = cfg.kids.parshiyos.find((p) => p.keys.some((k) => norm(k) === first) || norm(p.en.split(' · ')[0]) === first);
        if (hit) found[hit.keys[0]] = { id: x.videoId, published: x.published };
      }
      kids = { found };
      log(true, 'kids', ps.name, `${items.length} in feed`);
    } catch (e) { log(false, 'kids', ps.name, e.message); }
  }

  const byDate = (a, b) => String(b.published).localeCompare(String(a.published));
  const out = {
    kids,
    generated: new Date().toISOString(),
    today,
    articles: articles.sort(byDate).slice(0, 300),
    videos: videos.sort(byDate),
    episodes: episodes.sort(byDate),
    products,
    print,
    status: status.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name)),
  };
  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.writeFile(path.join(OUT_DIR, 'shteig.json'), JSON.stringify(out));
  const ok = status.filter((s) => s.ok).length;
  console.log(`\nWrote ${out.articles.length} articles, ${out.videos.length} videos, ${out.episodes.length} episodes, ${out.products.length} seforim. ${ok}/${status.length} sources OK.`);
}
/* ---------- daily learning (Hebcal libraries, diaspora schedule) ---------- */
const SCHEDULES = [
  ['Gemara', [['dafyomi', 'Daf Yomi', 'דף יומי'], ['dirshuamudyomi', 'Amud Yomi (Dirshu)', 'עמוד היומי'], ['dafweekly', 'Daf a Week', 'דף השבוע'], ['yerushalmi-vilna', 'Yerushalmi Yomi (Vilna)', 'ירושלמי יומי'], ['yerushalmi-schottenstein', 'Yerushalmi Yomi (Schottenstein)', 'ירושלמי יומי (שוטנשטיין)']]],
  ['Mishnah', [['mishnayomi', 'Mishnah Yomis', 'משנה יומית'], ['perekyomi', 'Perek Yomi', 'פרק יומי']]],
  ['Tanach', [['nachyomi', 'Nach Yomi', 'נ״ך יומי'], ['tanakhyomi', 'Tanach Yomi', 'תנ״ך יומי'], ['929', '929', '929'], ['psalms', 'Tehillim (monthly)', 'תהלים']]],
  ['Halacha', [['dirshudafhalacha', "Daf HaYomi B'Halacha (Dirshu)", 'דף היומי בהלכה'], ['kitzurshulchanaruch', 'Kitzur Shulchan Aruch Yomi', 'קיצור שו״ע יומי'], ['arukhhashulchanyomi', 'Aruch HaShulchan Yomi', 'ערוך השולחן יומי'], ['rambam1', 'Rambam (1 perek)', 'רמב״ם פרק אחד'], ['rambam3', 'Rambam (3 perakim)', 'רמב״ם ג׳ פרקים'], ['seferhamitzvot', 'Sefer HaMitzvos', 'ספר המצוות']]],
  ['Mussar', [['chofetzchaim', 'Sefer Chofetz Chaim', 'ספר חפץ חיים'], ['shemirathalashon', 'Shemiras HaLashon', 'שמירת הלשון'], ['pirkeiavotsummer', 'Pirkei Avos', 'פרקי אבות']]],
  ['Chassidus', [['tanyayomi', 'Tanya Yomi', 'תניא יומי']]],
];
const ALIYAH = [['Rishon', 'ראשון'], ['Sheni', 'שני'], ['Shlishi', 'שלישי'], ['Revi\'i', 'רביעי'], ['Chamishi', 'חמישי'], ['Shishi', 'שישי'], ['Shevi\'i', 'שביעי']];
const DAYS_HE = ['יום ראשון', 'יום שני', 'יום שלישי', 'יום רביעי', 'יום חמישי', 'יום שישי', 'שבת קודש'];
const BOOK_HE = { Genesis: 'בראשית', Exodus: 'שמות', Leviticus: 'ויקרא', Numbers: 'במדבר', Deuteronomy: 'דברים' };
const PREFIX = /^(Daf Yomi|Dirshu Amud HaYomi|Daf HaYomi B'Halacha|דַּף יוֹמִי|דַף הַיוֹמִי בַּהֲלָכָה):\s*/;

function sefariaRange(k, b, e) {
  const [bc, bv] = b.split(':'), [ec, ev] = e.split(':');
  return `${k}.${bc}.${bv}-${bc === ec ? ev : ec + '.' + ev}`;
}
function parshaFor(hd) {
  // the parsha read on the coming Shabbos (or the next Shabbos that has one)
  const sat = hd.onOrAfter(6);
  const evs = HebrewCalendar.calendar({ start: sat, end: new HDate(sat.abs() + 28), sedrot: true, noHolidays: true, il: false });
  const ev = evs.find((x) => x.getFlags() & flags.PARSHA_HASHAVUA);
  if (!ev) return null;
  const ley = getLeyningForParshaHaShavua(ev, false);
  return { ev, aliyot: ley.fullkriyah || ley.aliyot || {}, shabbos: ev.getDate() };
}
function buildLearning(cfg = {}) {
  const days = {};
  const base = new Date(); base.setUTCHours(12, 0, 0, 0);
  for (let i = -2; i <= 8; i++) {
    const d = new Date(base.getTime() + i * 864e5);
    const key = d.toISOString().slice(0, 10);
    const [y, m, dd] = key.split('-').map(Number);
    const hd = new HDate(new Date(y, m - 1, dd));
    const dow = hd.getDay();
    const groups = SCHEDULES.map(([group, list]) => ({
      group,
      items: list.map(([id, label, he]) => {
        let ev = null; try { ev = DailyLearning.lookup(id, hd, false); } catch { ev = null; }
        if (!ev) return null;
        let url = ''; try { url = ev.url() || ''; } catch { url = ''; }
        return { id, label, he, title: ev.render('en').replace(PREFIX, ''), heTitle: ev.render('he').replace(PREFIX, ''), url };
      }).filter(Boolean),
    })).filter((g) => g.items.length);
    const p = parshaFor(hd);
    let parsha = null, aliyah = null;
    if (p) {
      parsha = { en: p.ev.render('en'), he: p.ev.render('he'), shabbos: p.shabbos.greg().toISOString().slice(0, 10) };
      const n = dow === 6 ? 7 : dow + 1;
      const a = p.aliyot[String(n)];
      if (a) {
        const ref = sefariaRange(a.k, a.b, a.e);
        aliyah = { n, name: ALIYAH[n - 1][0], he: ALIYAH[n - 1][1], book: a.k, bookHe: BOOK_HE[a.k] || '', from: a.b, to: a.e, verses: a.v || null,
          url: `https://www.sefaria.org/${ref}?lang=bi`, targum: `https://www.sefaria.org/Onkelos_${ref}?lang=bi` };
      }
      const t = p.aliyot['1'], z = p.aliyot['7'];
      if (t && z) parsha.url = `https://www.sefaria.org/${sefariaRange(t.k, t.b, z.e)}?lang=bi`;
    }
    const skip = (cfg.hideHolidays || []).map((x) => String(x).toLowerCase());
    const holidays = HebrewCalendar.calendar({ start: hd, end: hd, il: false, noModern: true })
      .filter((e) => !(e.getFlags() & (flags.PARSHA_HASHAVUA | flags.DAF_YOMI | flags.MODERN_HOLIDAY)))
      .filter((e) => !skip.some((x) => e.getDesc().toLowerCase().includes(x) || e.render('en').toLowerCase().includes(x)))
      .map((e) => ({ en: e.render('en'), he: e.render('he') }));
    days[key] = { dow, dayHe: DAYS_HE[dow], hdate: hd.render('en'), hdateHe: hd.renderGematriya(), groups, parsha, aliyah, holidays };
  }
  return { days };
}

main().catch((e) => { console.error(e); process.exit(1); });

// Videos the site owner chose to hide: a YouTube link, an 11-character video id, or words from the title
function hiddenMatcher(list) {
  const ids = new Set(), words = [];
  for (const raw of list || []) {
    const s = String(raw).trim(); if (!s) continue;
    const m = /(?:v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/.exec(s);
    if (m) ids.add(m[1]); else if (/^[\w-]{11}$/.test(s)) ids.add(s); else words.push(s.toLowerCase());
  }
  return (v) => ids.has(v.id) || words.some((w) => `${v.title || ''} ${v.speaker || ''} ${v.channel || ''}`.toLowerCase().includes(w));
}
