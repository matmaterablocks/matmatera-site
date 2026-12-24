# CLAUDE.md — matmatera.com

This is Mat Matera's art portfolio: a static site (HTML, CSS, JS) with no build step. It's live at matmatera.com. This repo is the source of truth. The old Claude artifact "Website rebuild takeover" is only a reference now. Read `README.md` for the file layout and `ANTIGRAVITY.md` for the Drive sync pipeline. This file covers how to work here and the design decisions Mat has already made.

Mat is a painter and a principal interaction designer. He's not a developer, and he often works from his phone (a folding Pixel). Explain changes in plain terms: what changed on the page, not which lines of code.

## Every session

1. **`git pull origin main` before editing.** The Drive sync commits to `main` every hour.
2. After editing any `.css` or `.js` file, **run `python3 scripts/bust_cache.py`** before committing.
3. **Commit and push to `main`.** Each push deploys live through Cloudflare Pages within a minute or two. Mat prefers changes made on the live site so he can test them on his phone. Don't keep a separate prototype unless he asks for one.
4. Before saying a change is done, check the page at phone width and desktop width, and in light and dark mode.
5. If a Drive-sync commit doesn't show up live, any small commit to `main` triggers a fresh deploy.

## Working with Mat

- `.claude/settings.json` lets sessions read, upload and move Google Drive files and read the picking page without a prompt each time. Trashing Drive files and publishing artifacts still ask.

- If a planned approach fails, stop and ask before switching to a different method.
- If there's a quicker or cheaper way to do what he asked, mention it briefly and let him choose.
- For anything visual and uncertain, offer a couple of options or make it easy to undo.
- Keep hosting and storage at $0/month: Cloudflare Pages, free GitHub, GitHub Actions within the free minutes.
- Don't take down or delete the old Netlify project or the local `D:\PortfolioWebsite` copy. They're kept as references for a future design-work portfolio.

## What the site is for

- The site is about **his painting and drawing**. Visitors should see the work and be able to buy originals (by email inquiry, shown as price on request) or prints (on Etsy). His design career comes second.
- Keep it **simple and professional, with no AI design clichés**: no pill badges, no labeled metadata fields, no gratuitous gradients or floating widgets.
- There's no Home page. The Artwork page (`index.html`) is the front page. The top menu is: a swap icon, the section links, **Prints** and **Info**. The "Mat Matera" name in the header always links back to the artwork page.

## Artwork sections

| Nav / heading | Section id in `index.html` | Image folder |
|---|---|---|
| Paintings | `#oils` | `assets/paintings/` |
| Digital | `#digital` | `assets/digital/` |
| Pastels | `#pastels` | `assets/pastels/` |
| Drawings | `#charcoal` | `assets/drawings/` |

- Sections are organized by medium, never by year. The swap icon at the start of the section links switches to a second set, by subject: **Landscape**, **Still Life**, **Figure**, each a mix of every medium (cats and other animals count as Figure; Kitchen is Landscape). A work's subject is `data-subject` on its `<figure>`. A new work from the sync has none and shows under "More work" until it's tagged.
- **Stars and subjects come from Mat's private "Artwork picking" page** (artifact slug `06420370-c2b7-4e73-b229-d390b44a5270`). He stars the pieces that lead their section, sets each piece's subject, drags pieces into order and picks each section's big top spot there. One star counts in both views; each of the 7 tabs (4 mediums, 3 subjects) keeps its own order and top spot. When he says he's changed picks: export the page's `picks` and `order` collections (db_list with as_file, one file each), run `python3 scripts/apply_picks.py <picks file> <order file>`, check the page, then commit. It sets `data-subject`, `data-star`, `data-subj-pos` and `data-subj-top` on the figures, and for the medium sections moves the works into his order and his top piece into the `.featured` slot. Add newly published works to the picking page's `works.json` and `t/` thumbnails so he can star them. **Guess a subject for every newly published work** (Landscape, Still Life or Figure, by looking at the image) and write it to the page's `picks/<id>` as `g`, merging so his own fields stay. Never overwrite a subject he set. It's a first pass he corrects on the page; it goes live with his next Push. Tell him the guesses and any you weren't sure of. Mat may also ask from the picking page itself, with an "@Claude push the change i just made" comment sent to Claude: that reaches a session only while it is still open. Do the same steps, then reply in that comment thread with what changed on the site.
- **On hold, titles and the Push button (picking page, 2026-12-16).** A pause button puts a work **on hold**: `apply_picks.py` gives its figure `data-hold="1"` and `hidden`, so it's off the site everywhere (both views, counts, large view) but stays in `index.html`, ready to come back when he un-holds it. Never delete a held work. The page's details panel also edits a work's **title and medium** (picks fields `t` and `m`); `apply_picks.py` rewrites `data-title`, `data-medium`, the caption and the alt text. File names and ids never change, so stars and order keep working. The page has a list view (default) for ordering by drag dots, plus Small and Large views. Its **Push changes** button sets the scheduled task `trig_01Ktqs4RHTwFQ5deVKgiNF4B` ("Push artwork picks to matmatera.com") to run once, a minute later (`update_trigger` with `run_once_at` and `enabled: true`). That timed run wakes one dedicated Claude Code chat, "📌 KEEP · DON'T ARCHIVE · Push button for matmatera.com" (session `session_01Bb83BghprXaAHHnyZsRByz`, set up 2026-12-16 with this repo attached so it can push). A forced run (`fire_trigger`) doesn't work: it ignores the bound chat and starts a fresh session with no repo. The task's prompt tells that chat to read `picks` and `order` from the page's database itself, run `apply_picks.py` (which takes files or folders), check the page and push to `main`; Mat sees the result in that chat. Only that chat can change the task's prompt. Between presses the task shows as disabled (it ran once); that's normal. The page records the time in `push/last`. The first version (a task that started a fresh session each time, now disabled as `trig_013oDq57qMm1RrEThNUURf57`) was refused the push because fresh sessions had no repo. If the 📌 chat is ever archived, the button stops working: unarchive it, or make a new chat with this repo, point a new task at it and put the new task id in the picking page's `PUSH_TRIGGER`. If the button fails, Mat can say "push my picks" in any session of this repo and you do it the manual way above.
- **Adding art:** Mat drops images, usually from his phone, into the Drive folder `matmatera-incoming`, in the subfolder for the section (Paintings, Pastels, Drawings, Digital). The **file name becomes the title**, so no note file is needed. The hourly workflow (`.github/workflows/publish-art.yml`) publishes them. It can also be run by hand from GitHub Actions (`workflow_dispatch`). The full steps, subject guessing included, are in the repo's own skill, `.claude/skills/add-site-artwork/SKILL.md`, which loads in every session here. If an older add-site-artwork skill from Mat's account also shows up, follow the repo's. Rules for the site live in this repo (this file and that skill), so update them here, not in account skills or memory.
- **File names:** files Mat doesn't show visitors are lowercase with hyphens (`childs-gallery.jpg`). The sync turns an all-lowercase name's hyphens into spaces and capitalizes each word ("Childs Gallery"). A short one-line Drive description on the image overrides that title, for what a file name can't hold ("Child's Gallery").
- **Photo prep:** new photos wait in the Drive folder `matmatera-art-storage` (by section), which is never published. When Mat says a photo is there: download it with the Drive connector (the image is saved to a local file), run `scripts/prep_photo.py` (needs `pip install opencv-python-headless`), and look at its `_check.jpg`. Then upload the jpg to that section's `Ready` subfolder with the site title as its Drive description, and send Mat the check sheet. He answers with a code such as **B3** (colour A–D, sheen 1–4), and you rerun with `--pick B3`. The default is B2: Mat found strong sheen taming made the paint stop looking like paint. Moving a file into `matmatera-incoming` publishes it, so only do that when he asks.
- Medium labels: every pastel is just **"Oil pastel"**. The Self-Portrait is **"Charcoal"**. The figure studies are mostly pencil; only Figure Study 3 (the seated figure from behind) is charcoal.
- Titles: the site's existing titles beat Drive file names. Figure Study 1–6 are numbered in page order "for now", which is an exception Mat chose. Don't start new numbered series without asking, because removing one leaves a gap. `ANTIGRAVITY.md` still says "never number"; Mat's newer choice for the figure studies wins.
- **Sold originals** get `data-sold="1"` on the `.zoom` link, which shows "Original sold". Where a print exists, add `data-print="<Etsy listing URL>"`, which shows "Print available" and a "Buy a print" link in the large view. Sold: Calvin Theater, Joe's Pizza, Downtown, Northampton Panorama, Dad's Shed.
- **Featured piece (big top spot):** "Hiding" (the donuts painting, oil on wood) sits in the `.featured` slot at the top of Paintings. The Drive sync never touches that slot. Mat now sets each section's top spot on the picking page; `apply_picks.py` moves it.
- Northampton Panorama also appears as a decorative band at the top, inside the content column. It stays a normal work in Paintings too; the band must not replace it.

## Layout decisions already made

- Gallery-grey light-mode wall **`#F2F2F0`** (not pure white), plus a dark mode.
- The menu links stay the text colour (blackish in light mode, whitish in dark). The link of the section in view turns the accent orange with an underline, the same for every section (Mat tried per-section colours on 2026-12-15 and took them back). Hover colour applies only with a real hover, so a tap doesn't leave a link orange on phones.
- The section bar sticks to the top while scrolling. On phone widths only, it has an up arrow back to the top. No floating Top or Etsy buttons.
- Masonry grid: two columns on phones (folded Pixel), three when the Pixel is opened or held in landscape. At three-column widths the featured piece spans two columns, with other works stacked in the third column beside it.
- A section with starred works shows just those (plus the `.featured` slot), then a "Show N more" button that opens the rest in place. A section with no stars yet and over about 20 pieces shows its first 6 the same way. `/?section=<id>` still shows one section in full.
- No page pinch-zoom on the Artwork page; zoom happens only in the large view.
- Large view: picture full width with no top gap. Small images may stretch. Previous, Next and Close stay fixed on top of the picture and flip light or dark to stand out from it. No "ask about this painting" link.
- The Prints link in the top menu shows a small pop-up saying the visitor is leaving for Etsy (shop: etsy.com/shop/MatMateraArt).
- Each artwork's space shows its own colour while loading (`--c`, added by `scripts/add_tones.py`). `matmatera.com/?slow` simulates a slow connection so Mat can check it on his phone.
- Colour stripes (exhibition pop-up, bottom band, Info page) match the painted opening strip in lighter tints: warm middle, cool light-blue ends, a touch of saturated red, the original saturated blue as the last rectangle. Pop-up label text uses the stripe's light coral.

## Info page

- One page for About and Contact. Its header matches the Artwork page's, and its colours match the Artwork palette (no cream background).
- Contact is an email link (matmatera@gmail.com). There's no form.
- The exhibition list is titled "Selected Exhibitions & Collections" and is set like an artist's CV.
- The most recent show leads that list in the larger type on the tinted block (`li.next`). Once a show has ended, its entry is just the name and the gallery, with no dates and no "Upcoming" label (Mat, December 22, 2026).

## Exhibition bar and pop-up (off since December 22, 2026)

- The slim bar at the top and the card it opens (`<dialog id="show">`) came down after Think Small ended. Their markup and the steps to turn them back on are in `parked/exhibition-bar.md`.
- Their styles in `artwork.css` and code in `site.js` stay in place, idle, for the next show. Don't remove them as unused.
- The card opens only from the bar, never automatically.

## Paint reference (Mat's own tool, not part of the portfolio)

- `paint-reference.html` plus `assets/paint-reference/`, live at matmatera.com/paint-reference since December 23, 2026. Mat opens a photo, reworks its shapes with four sliders, or taps objects in Cutouts to lift them off, move and resize them. **Don't link to it from the site**, and keep its `noindex`.
- It moved here from the "Paint reference" Claude artifact, because artifacts can't serve the recognition model's files. The artifact is the older version without recognition. Make changes here.
- Photos never leave the device. Keep it that way.

## Light Maker (Mat's own tool, not part of the portfolio)

- `light-maker.html` plus `assets/light-maker/`, at matmatera.com/light-maker since December 24, 2026. Mat picks colors on a cube and it describes the light. In Relight photo he taps an object, the tool finds its light and shadow sides, and he recolors them. **Don't link to it from the site**, and keep its `noindex`.
- It grew from the "Cube light finder" Claude artifact, which Mat keeps as a separate page without tapping. Changes here don't reach it.
- `core.js`, `cut.js`, `see.js` and `see/` are unchanged copies from Paint reference. `shapes.js` is Light Maker's own. Keep the license files in `see/`.
- Photos never leave the device. Keep it that way.

## SurfacePaint (Mat's own drawing app, not part of the portfolio)

- The Pixel Fold web version of the drawing app on his Surface Pro 3. It lives in `assets/surfacepaint/`; `surfacepaint.html` sends matmatera.com/surfacepaint there. Published December 23, 2026. **Don't link to it from the site**, and keep its `noindex`.
- It's in `assets/` because the build publishes only the top-level pages and `assets/`. Keep its files together: every path inside is relative, and `sw.js` must sit beside its `index.html`.
- The brush panel starts minimized on narrow screens (the folded phone) so it doesn't cover the color picker.
- The desktop version is a separate Windows app that Mat develops in Antigravity. Its source isn't in this repo.

## Groceries (Mat and his wife's shared list, not part of the portfolio)

- `groceries.html` plus `assets/groceries/` and `functions/api/groceries.js`, at matmatera.com/groceries since December 24, 2026. It replaced a Google Keep note, because signing in to Google was a hassle for her. She's on an iPhone, Mat's on the Pixel. **Don't link to it from the site**, and keep its `noindex`.
- It opens with a private code in the link (`?k=`). **This repo is public: never write that code in a file, commit or screenshot here.** It's in the `lists` table of the Cloudflare D1 database `groceries`. If the link ever gets out, change the code in both tables.
- `ops.js` holds the list's rules and runs both on the phones and on the server, so change behaviour there. `emoji.js` is the word list for the little pictures: the phone's own emoji where one fits, else our own drawing from `art.js` (Mat likes these; draw more when an item has none, and check them on white and on the dark paper). The widget shows only emoji. After editing any of them, run `scripts/bust_cache.py`.
- `wrangler.toml` is now the source of truth for the Cloudflare project's settings; the dashboard can't edit the same ones.
- The look is a small storefront: an awning in a colour picked for each store (Lee's, Market Basket, Trader Joe's, Whole Foods, Stop & Shop), a paper receipt, a cart that fills up. The site's house rules (no rounded corners and so on) don't apply here: Mat asked for fun and whimsical, done professionally.
- Mat's Android home-screen widget "Grocery list" is a private Claude artifact (slug `3f3b6486-c222-4aea-a1a8-7e85840c4f1d`), changed with the android-widget-builder skill. It reads and ticks the list through the same function, with `&view=widget`; keep that reply's shape. Its code holds the private link, so never copy it into this repo. If the link's code changes, change it there too.
- **Dark mode colors** (2026-12-24): Mat found the first ones muted and too close to the background. Each store's night color must stand out from both the near-black page (`#14110e`) and the dark paper: about 1.5 to 1 in contrast at least, where the first ones had 1.02 to 1.09. He likes light mode as it is.
- The strip at the bottom of the screen in the installed app takes its one color from the manifest, which can't hold a light and a dark one. The page says which mode the phone is in (a small cookie), and the manifest answers with that color, in both `theme_color` and `background_color`, because reports differ on which one Chrome uses. The phone picks up a change when Chrome next checks the app, reportedly about once a day (2026-12-24).
- Pinching never zooms the page: it resizes the list's text, boxes and icons (80% to 150%), as in a messaging app, and each phone remembers its own size. No full-screen button: Mat tried one on 2026-12-24 and took it out.
- Press and hold any item to drag it to a new place (no handle icon: Mat likes it simple). Each store in the title remembers its own order, because Mat groups items by where they are in that store; it's learned from the dragging (`lists.orders` in the database), and a bought item goes back to its spot when it's added again. Items not yet placed at that store come last. Both phones and the widget share it. A star makes an item bold but never moves it: Mat had starred items go to the top and took that back on 2026-12-24, because in a long list the item seemed to vanish.
- **More than one store at once** (Mat and his wife sometimes split up, 2026-12-24). With one store the page keeps its original look, awning and colors of that store, and adds a store with a small **Add store** button on the awning at the right. (A big "Groceries" sign in Chango lettering sat there for a day; Mat found it a mess and may want something better later. It's in commit 705a1ec.) With more, one shared gold awning, then each store as its own block in its own color, with its own name, count, cart, **its own Add box** (one shared box was tried and turned down), sold out and order. Mat's calls: no combined title ("Lee's + MB"), **no extra row at the top** (vertical space on the phone matters most, so the bells sit by the store names) and no awning for each store. **Each store's header is one line: head, name, count, bell, cart** (2026-12-24, after Mat found fold, Empty, Change, I'm going, a minus icon, then a "…" and an arrow too many). Tap the name to fold the store (no arrow: Mat's call), tap the head (a dashed empty one when nobody is going) to say who's going, swipe the line left to remove the store. That asks first, and what's left there goes to the first one, with Undo. With a mouse, which can't swipe, the head's sheet has a Remove link; on a phone it has a one-line tip. Don't add more controls there. Items drag between stores. Bought before items can be pressed and dragged up into a store too; the library folds away while one is held, and dropping on a store's name uses the spot it remembers. "Bought before" also shows a small button for each store, by short name: Lee's, MB, W Foods, S&S, TJ's (`short` in `ops.js`). In the database `lists.more` holds the other open stores and `items.shop` says which one an item is for.
- **Who's going where** (2026-12-24): tap the head at the left of a store's name, then the person who's going. The same sheet opens by itself right after a store is added (Mat asked for that). The head shows to the left of the store's name on both phones, and that store comes first on that person's own phone only (`seenBy` in `ops.js`; `lists.going` in the database, forgotten after 20 hours). The shared order of the stores doesn't change, so "the first store" in the code is still the shared one. No heads in the Add box or on items. With one store, the head by the name is the phone's owner (tap it to change whose phone it is); with more, that's the line at the bottom.
- A swipe or a drag first unselects the Add box (`hush`), or the phone's keyboard can come back (Mat, 2026-12-24).
- Swiping an item left takes it off the list into Bought before, typed-in ones too (`shelve` in `ops.js`), with Undo.
- **The ride home** (`car.js`, 2026-12-24): Done shopping saves the list first, then shows a full-screen 3D scene over it: the groceries fly from the cart into the car, the hatch shuts, and it drives off through giant food. Drawn straight in WebGL with no library, so it works offline and loads only when it's needed. A finger turns it, a tap honks. The panel below has a ready-written message ("All done, on my way home!") that goes through the bell (`say` in the ring), with "Text it instead" and "Back to the list". Undo comes back after it closes. **The ride is mostly for the other phone** (Mat, 2026-12-24): Done shopping saves it (`ride` op, kept in the bell's JSON), and the other phone plays it on tapping the message, on tapping the alert, or from the link in a text (`&ride=1`, which also replays the last ride). It never plays there by itself. A phone without 3D gets just the panel; one that asks for less motion gets a still picture.
- "Bought before" is their library of items, A to Z with letter headings. It starts folded each time the list opens; tapping its title opens it. Names there are plain ("Ground beef", no amounts); lasting preferences go in the note ("Not honey").
- **Letters at the side** (2026-12-24, Mat's idea): scrolling in an open Bought before brings a strip of its letters at the right edge; slide a finger along it to jump. It leaves by itself after a moment, because it covers the items' "…".
- **Small touches** (`fun.js`, 2026-12-24): a burst, a climbing note and a little buzz (Android) on each tick, a word now and then ("Fresh!"), rows that drop into place, buttons that give. They play on top of the list: nothing may ever wait for one, and they're off for people whose phone asks for less motion. "Sounds on/off" at the bottom of the list is remembered by each phone and silences the bell's sound too.
- **The bell** beside the store name rings the other phone. With more stores open each has its own bell, which tells only about that store (`bell.shops` and `rang` in `ops.js`; Mat asked for that on 2026-12-24). List open there: a shop bell drops from the awning with a sound (made in code) and says what's new. List closed: a phone alert (Web Push from `functions/api/groceries.js`, free, no account). Alerts need a yes on each phone, by tapping its bell once; an iPhone allows them only when the list is opened from its Home Screen. The signing key pair is in the database (`sender`), never in this repo.
- **Sold out:** swipe an item right, or use its "…" panel. No sold out button on the items: Mat tried a stamp on each and found it gloomy, as things usually aren't sold out. It moves to "Sold out here" (tapping it there puts it back in its spot on the list, never straight into the cart: Mat found that confusing), out of the count and the star reminder, and comes back after Done shopping or when the store changes. Sold out items collect in a bar at the bottom until Mat taps Text, so one message covers several (he asked for that; a web page can't send a text by itself). Each phone asks for the other one's number once and keeps it to itself (no "change number" link, Mat had it removed; tapping your own face and picking again clears it): never put it, or anyone's name, in this repo.
- `spell.js` fixes capitals and suggests spellings ("Did you mean Carrots?", under the Add box). **Never block or change a word on its own:** odd words can be real (Ghia). Anything kept isn't asked about again. If it questions a real grocery word, add the word there.
- Tapping Add with nothing typed opens the keyboard and asks "What do we need?", because both of them reached for Add first.
- It has to keep working with no signal in the store: ticks are saved on the phone and sent later. Test that after any change.

## Parked work

- The **Design page** is not linked anywhere on the site until Mat says it's ready. Keep it intact. The material that was taken off it (the Lexia ELD description and last two images, and the GSN Casino Unity story and its video link) is saved in the "Website rebuild takeover" artifact at `project/art-first/_source/src/parked/design-parked.html`.
- When Design comes back, it gets its own page in the top menu, kept distinct from Artwork.
