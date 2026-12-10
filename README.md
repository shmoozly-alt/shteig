# Shteig — grow every day

Shiurim, podcasts, moving music, seforim and paths to grow, gathered every hour from the best Torah sites in English and Hebrew.

## How it works

- **Every hour** GitHub runs `scripts/update.mjs`. It checks every source in `config/sources.json` and republishes the site:
  - **Articles** from Torah and inspiration sites (RSS), in English and Hebrew (Olamot, Yeshiva.org.il, Meir TV, Hidabroot…)
  - **YouTube videos** from shiur and music channels (TorahAnytime, Rabbi YY Jacobson, Chazaq, Baruch Levine, Avraham Fried, Shwekey, Ishay Ribo…). They play right on the page.
  - **Podcast episodes**, found through Apple Podcasts. They play in the player at the bottom of the page. Shows marked `"filter": "torah-only"` (Meaningful People and Living Lchaim's Inspiration for the Nation) only show episodes about Torah, rabbanim and growth: an episode must mention a Torah word (rabbi, rosh yeshiva, emunah, Torah, yeshiva…) and none of the blocked topics (divorce, politics, court cases, abuse, addiction…). The word lists are `episodeFilter` in `config/sources.json`; add an exact title to `blockedTitles` to hide any episode that slips through.
  - **TorahAnytime:** the newest shiurim from TorahAnytime's YouTube channel, sorted by speaker, play right on the page, plus a hand-picked "Best of TorahAnytime" row (`torahanytime` in `config/sources.json`) and links to shiurim on torahanytime.com.
  - **New seforim** from stores built on Shopify (Judaica Square, Israel Bookshop, Seforim Place…). "Buy" opens the store's own product page.
  - **Torah in print:** the newest weekly parsha sheet or booklet from Torah Wellsprings (English and Hebrew, from the Torah Wellsprings Archive), Toras Avigdor, Sichos Yisroel and Olamot, plus 19 more booklets in English and Hebrew through TorahBooklets.com. Each "Read" button opens the publisher's own PDF or page. The list is `print` in `config/sources.json`: to add a booklet from TorahBooklets.com, copy one of the `more` entries and change the name and the `/booklet/…/` address.
  - **Quote of the day** at the top of the page: a short quote on growth, derech halimud or chizuk, in Hebrew and English with its exact source. Everyone sees the same quote all day, and it changes at midnight. The list is `quotes` in `config/sources.json`; add one by copying an entry (`en`, `he`, `who`, `source`). Leave `he` empty when there is no original Hebrew text. To preview a specific quote, add `?quote=5` to the site address.
  - **Today's learning** at the top of the page: the day of the week (English and Hebrew), the Hebrew date, holidays, this week's parsha, **Shnayim Mikra for today** (one aliyah a day, Sunday to Shabbos, with links to the Mikra and Targum Onkelos), and today's portion in **22 daily learning programs**: Daf Yomi, Amud Yomi (Dirshu), Daf a Week, Yerushalmi Yomi (Vilna and Schottenstein), Mishnah Yomis, Perek Yomi, Nach Yomi, Tanach Yomi, 929, Tehillim, Daf HaYomi B'Halacha (Dirshu), Kitzur Shulchan Aruch Yomi, Aruch HaShulchan Yomi, Rambam (1 and 3 perakim), Sefer HaMitzvos, Sefer Chofetz Chaim, Shemiras HaLashon, Pirkei Avos (summer Shabbosos) and Tanya Yomi. These are calculated with Hebcal's open-source libraries (diaspora schedule), so they never depend on another website being up. Visitors can step forward or back a few days.
- Visitors who keep the page open see a "new items" button when fresh content arrives.
- If a source fails one hour, its earlier items stay on the page.

## Files

| File | What it does |
|---|---|
| `index.html`, `assets/style.css`, `assets/app.js` | The website |
| `assets/brand/` | The Shteig logo (SVG and PNG, light and dark) |
| `config/sources.json` | Every site, YouTube channel, podcast, store (Z. Berman is the featured store), featured song and growth path |
| `scripts/update.mjs` | The hourly collector |
| `.github/workflows/update.yml` | Runs the collector every hour and publishes the site |

---

## Setup on GitHub (same steps as Shmoozly)

1. **New repository:** on GitHub click **+ → New repository**, name it `shteig`, choose **Public**, leave everything else unchecked, click **Create repository**.
2. **Upload:** unzip `shteig.zip`, open the `shteig` folder, select everything inside, drag it onto **uploading an existing file**, click **Commit changes**.
3. **Add the hidden workflow file** (the uploader skips it): **Add file → Create new file**, name it `.github/workflows/update.yml`, paste the contents of `update.yml` from the zip, click **Commit changes** twice.
   - The file must start with `name: Update Shteig every hour`. If a stray word like `yaml` ends up on the first line, delete it.
4. **Settings → Pages → Source: GitHub Actions.**
5. **Actions tab → Update Shteig every hour → Run workflow.** Wait for the green check.

Your site is then live at `https://YOUR-USERNAME.github.io/shteig/`. Check it there before moving shteig.com.

## Turning on Google sign-in (free, about 15 minutes)

Until you do this, visitors can still save shiurim, follow rabbanim and pick their learning; it's kept on their own device. After this, a **Sign in** button with Google appears and everything syncs across their devices.

1. Go to **console.firebase.google.com**, sign in with your Google account, click **Create a project**, name it `shteig`. You can turn Google Analytics off. The free "Spark" plan is enough.
2. **Build → Authentication → Get started → Sign-in method → Google → Enable**, choose your support email, **Save**.
3. Still in Authentication: **Settings → Authorized domains → Add domain**. Add `shteig.com` and `YOUR-USERNAME.github.io`.
4. **Build → Firestore Database → Create database**, choose a location near you, start in **production mode**. Then open the **Rules** tab, replace everything with the rules below and click **Publish**. They let each person read and write only their own profile:
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{uid} {
         allow read, write: if request.auth != null && request.auth.uid == uid;
       }
     }
   }
   ```
5. Click the **gear icon → Project settings → General → Your apps → Web (</>)**. Name the app `Shteig` (don't tick Firebase Hosting) and click **Register app**. Firebase shows a block with `apiKey`, `authDomain`, `projectId` and `appId`.
6. In GitHub, open `config/firebase.js`, click the pencil, and replace `window.SHTEIG_FIREBASE = null;` with your values:
   ```
   window.SHTEIG_FIREBASE = {
     apiKey: "…",
     authDomain: "…",
     projectId: "…",
     appId: "…"
   };
   ```
   Commit. A few minutes later the site shows **Sign in**. These values are meant to be public; the rules in step 4 are what keep each person's data private.

What a signed-in visitor gets: ♥ to save any shiur, song or episode; **+ Follow** on any rav, singer or podcast (their new shiurim then show first and in "My Shteig"); ★ next to any daily learning program to make it theirs, with a ✓ to mark it done each day.

## Pointing shteig.com to the new site

Weebly can't run the hourly updates, so the site lives on GitHub and shteig.com points to it. **This replaces whatever Weebly currently shows at shteig.com.**

1. In GitHub: **Settings → Pages → Custom domain**, type `shteig.com`, click **Save**.
2. In Weebly, open your domain's **DNS settings** (Weebly's help page is "Manage DNS Records"). Delete the existing `A` records for `@` and add these four:
   ```
   A   @   185.199.108.153
   A   @   185.199.109.153
   A   @   185.199.110.153
   A   @   185.199.111.153
   ```
   And for `www`:
   ```
   CNAME   www   YOUR-USERNAME.github.io
   ```
3. Wait up to a few hours for DNS to update, then go back to **Settings → Pages** and tick **Enforce HTTPS**.

If shteig.com was bought somewhere else (GoDaddy, Namecheap…) and only connected to Weebly, make these changes at that company instead.

**Want to keep the Weebly site too?** Point a subdomain such as `learn.shteig.com` to GitHub instead (a single `CNAME learn → YOUR-USERNAME.github.io` record, and `learn.shteig.com` as the custom domain), and link to it from your Weebly site.

---

## Checking which sources work

Open the latest run in **Actions → build → Collect new content**. Each source shows `OK` or `FAIL`:

```
OK   youtube  Baruch Levine                        8 videos
OK   podcast  The Parsha Podcast                   4 episodes
FAIL site     Some Site                            No working RSS feed found
FAIL store    Feldheim                             HTTP 404 (shown as a link)
```

- **Sites:** the collector finds each RSS feed automatically. If one fails and you know its feed address, add `"feeds": ["https://…/feed/"]` to that site in `config/sources.json`. Set `"feed": false` to stop trying (it stays in the directory).
- **Stores** that aren't on Shopify (Feldheim, ArtScroll, Eichlers, The Judaica Place) always show as "Shop" links. That's expected.

## Editing content (all in `config/sources.json`)

- **Add a YouTube channel:** `{ "name": "…", "id": "UC…", "section": "shiurim" }`. The id is the `UC…` part of the channel's address (youtube.com/channel/**UC…**). Sections: `shiurim`, `inspiration`, `hebrew`, `music`.
- **Add a podcast:** find it on Apple Podcasts; the number after `id` in its address is the `apple` value.
- **Change the "Most moving songs":** edit `featured.songs`. The `id` is the part after `v=` in a YouTube link.
- **Earn from seforim sales:** join a store's affiliate program and put your tag in that store's `ref` (for example `"ref": "ref=shteig"`). It's added to every link to that store.
- **Today's step** tips and the **Paths to Grow** cards are also in this file.
- **Learning Tools links:** edit `tools`. Each group has a `title` and `items` (name, url, short description, icon). Groups: Seforim libraries, Kashrus, Calendar & zmanim, Davening & learning together.

## Hiding a video

- Open `config/sources.json` on GitHub, click the pencil, and put the video's YouTube link (or a few words from its title) between quotes in `"hideVideos": []` near the top, e.g. `"hideVideos": ["https://www.youtube.com/watch?v=XXXXXXXXXXX"]`. Separate several with commas. Commit.
- The video disappears from every section right away, and the hourly update stops collecting it.

## Featured: Reb Elimelech Biderman

- The dark featured section near the top ("R' Biderman" in the menu) shows his newest clips from his YouTube channel (@RebMeilichBiderman), with the newest one large, plus this week's Torah Wellsprings and links to his TorahAnytime pages.
- The channel is the first entry in `youtube` (section `biderman`). Links and the backup clips shown before the first update are in `biderman` in `config/sources.json`.

## Shteig4Kids (`kids.html`)

- A separate page for kids, linked from the colorful Shteig4Kids card on the home page and the "4Kids" menu button.
- **Parsha stories:** Hidabroot's "The Weekly Parsha Story" for every parsha, in order, grouped by sefer, with this week's parsha at the top. The list is in `kids.parshiyos` in `config/sources.json`. Each hourly run also checks Hidabroot's playlist and adds new episodes by itself, including the parshiyos that don't have one yet.
- **Story time:** TorahAnytime picks in `kids.storytime`. A pick with `"parsha"` is labeled "This week" or "Next week" automatically; a pick with `"when": "Chanukah"` (or another yom tov name) only shows during that yom tov.
- The update file copies every `.html` page (`cp *.html _site/`), so new pages are published automatically.

## Videos while scrolling

- Three dark "Watch" strips sit between sections (`watch1`, `watch2`, `watch3` in `index.html`). They fill themselves with the newest videos that aren't already shown higher up.
- When a video scrolls into the middle of the screen it plays silently as a preview; tapping it plays it with sound. Only one preview plays at a time, and it stops when scrolled away.
- Visitors can turn previews off (the "Auto-play" button on each strip, or in the footer). They're off automatically for people whose phone is set to reduce motion or save data.

## Zmanim

- Zmanim are calculated right in the visitor's browser with the free Hebcal library (`assets/vendor/hebcal-core.min.js`), so they work with no account or fees.
- A visitor types a zip code (looked up through Hebcal's free zip service) or taps "Use my location". Their place is remembered: in their Google profile when signed in, otherwise in that browser.
- MyZmanim doesn't offer free embedding; its data feed is a paid service with a private key, and a private key can't be put into a public website. So Shteig uses Hebcal and links to MyZmanim for anyone who wants more opinions. If you ever buy MyZmanim's feed, it needs a small server of its own to hide the key.

## Notes

- Videos play through YouTube's privacy-enhanced embed (`youtube-nocookie.com`).
- GitHub pauses hourly runs in public repositories after 60 days with no changes. It emails you first; one click re-enables it.
- Shteig shows titles, short excerpts and images from each source and links to the original. If a publisher asks to be removed, set its `feed` to `false` or delete it.
- Contact email in the footer (`hello@shteig.com (sample)`) is in `index.html`.
