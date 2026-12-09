/* Shteig accounts: Google sign-in through Firebase, with a profile kept on the device until sign-in.
   Profile = saved items, followed rabbanim/shows, chosen learning programs, and which ones were done each day. */
(() => {
  'use strict';
  const LS = 'shteig-profile';
  const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const blank = () => ({ saved: {}, follows: [], programs: [], done: {}, place: null, learned: {} });
  const subs = [];
  let profile = load();
  let user = null, auth = null, db = null, ready = false;
  const cfg = window.SHTEIG_FIREBASE && window.SHTEIG_FIREBASE.apiKey ? window.SHTEIG_FIREBASE : null;

  function load() { try { return Object.assign(blank(), JSON.parse(localStorage.getItem(LS) || '{}')); } catch (e) { return blank(); } }
  function prune() { const keep = Object.keys(profile.done).sort().slice(-40); const d = {}; for (const k of keep) d[k] = profile.done[k]; profile.done = d; }
  function persist() {
    prune();
    try { localStorage.setItem(LS, JSON.stringify(profile)); } catch (e) { /* private mode */ }
    if (user && db) db.collection('users').doc(user.uid).set(Object.assign({}, profile, { updated: Date.now() })).catch((e) => console.warn('Could not save profile', e));
    subs.forEach((f) => f());
  }
  function merge(cloud) {
    if (!cloud) return;
    profile.saved = Object.assign({}, profile.saved, cloud.saved || {});
    profile.follows = [...new Set([...(cloud.follows || []), ...profile.follows])];
    profile.programs = [...new Set([...(cloud.programs || []), ...profile.programs])];
    const done = Object.assign({}, cloud.done || {});
    for (const [k, v] of Object.entries(profile.done)) done[k] = [...new Set([...(done[k] || []), ...v])];
    profile.done = done;
    if (!profile.place && cloud.place) profile.place = cloud.place;
    const lm = Object.assign({}, cloud.learned || {});
    for (const [k, v] of Object.entries(profile.learned || {})) lm[k] = Math.max(lm[k] || 0, v);
    profile.learned = lm;
  }
  const script = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });

  async function start() {
    if (!cfg) { ready = true; subs.forEach((f) => f()); return; }
    try {
      await script(FB + 'firebase-app-compat.js');
      await script(FB + 'firebase-auth-compat.js');
      await script(FB + 'firebase-firestore-compat.js');
      window.firebase.initializeApp(cfg);
      auth = window.firebase.auth(); db = window.firebase.firestore();
      auth.onAuthStateChanged(async (u) => {
        user = u;
        if (u) { try { const snap = await db.collection('users').doc(u.uid).get(); merge(snap.exists ? snap.data() : null); } catch (e) { console.warn(e); } persist(); }
        ready = true; subs.forEach((f) => f());
      });
    } catch (e) { console.warn('Sign-in is unavailable right now', e); ready = true; subs.forEach((f) => f()); }
  }

  const today = () => new Date().toLocaleDateString('en-CA');
  window.Shteig = {
    get enabled() { return !!cfg; },
    get ready() { return ready; },
    get user() { return user ? { name: user.displayName || '', first: (user.displayName || '').split(' ')[0], photo: user.photoURL || '', email: user.email || '' } : null; },
    get profile() { return profile; },
    onChange(f) { subs.push(f); },
    async signIn() {
      if (!auth) return;
      const p = new window.firebase.auth.GoogleAuthProvider();
      try { await auth.signInWithPopup(p); } catch (e) { if (/popup|environment/.test(e.code || '')) await auth.signInWithRedirect(p); else throw e; }
    },
    async signOut() { if (auth) await auth.signOut(); profile = blank(); try { localStorage.removeItem(LS); } catch (e) { /* ignore */ } subs.forEach((f) => f()); },
    isSaved: (k) => !!profile.saved[k],
    toggleSave(k, item) { if (profile.saved[k]) delete profile.saved[k]; else profile.saved[k] = Object.assign({ at: Date.now() }, item); persist(); },
    follows: (n) => profile.follows.includes(n),
    toggleFollow(n) { profile.follows = profile.follows.includes(n) ? profile.follows.filter((x) => x !== n) : [...profile.follows, n]; persist(); },
    hasProgram: (id) => profile.programs.includes(id),
    toggleProgram(id) { profile.programs = profile.programs.includes(id) ? profile.programs.filter((x) => x !== id) : [...profile.programs, id]; persist(); },
    isDone: (id) => (profile.done[today()] || []).includes(id),
    get place() { return profile.place; },
    setPlace(pl) { profile.place = pl; persist(); },
    learnedOn: (d) => (profile.learned || {})[d] || 0,
    addLearned(d, sec) { profile.learned = profile.learned || {}; profile.learned[d] = Math.round((profile.learned[d] || 0) + sec); const ks = Object.keys(profile.learned).sort(); while (ks.length > 60) delete profile.learned[ks.shift()]; persist(); },
    toggleDone(id) { const t = today(); const d = profile.done[t] || []; profile.done[t] = d.includes(id) ? d.filter((x) => x !== id) : [...d, id]; persist(); },
  };
  start();
})();
