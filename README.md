# matmatera.com

Mat Matera's art portfolio: a plain static site (HTML, CSS, JS) with no build step.

- `index.html` is the front page and holds all the artwork (Paintings, Pastels, Drawings, Digital). `artwork.html` only redirects old links to it. `info.html` is Info, and `thanks.html` is the page shown after the inquiry form is sent.
- The exhibition bar and its pop-up card are off between shows. The saved markup and the steps to turn them back on are in `parked/exhibition-bar.md`.
- Images live in `assets/`, one folder per section: `paintings/`, `pastels/`, `drawings/` and `digital/`, plus `info/` for the Info page.
- Contact on Info is an email link (mailto:matmatera@gmail.com); there is no form.
- Every push to `main` deploys automatically through Cloudflare Pages (project `matmatera-site`, build command copies the site files into `dist/`). DNS and the domain registration are also at Cloudflare.
- Grid images use 800px and 1200px copies made by `scripts/make_thumbs.py`; the Drive sync runs it automatically.
- `paint-reference.html` is Mat's private-use photo tool (matmatera.com/paint-reference). Nothing links to it and search engines are told to skip it. Its files are in `assets/paint-reference/`; `see/` there holds the object-recognition model, which runs on the visitor's own device. The site's build only publishes the top-level pages and `assets/`, so a new top-level folder would not go live.
- `surfacepaint.html` opens Mat's private-use drawing app for his phone (matmatera.com/surfacepaint). Nothing links to it and search engines are told to skip it. The app itself is in `assets/surfacepaint/`.
- `light-maker.html` is Mat's private-use color and light tool (matmatera.com/light-maker). Nothing links to it and search engines are told to skip it. Its files are in `assets/light-maker/`, including its own copy of the object-recognition model.
- `groceries.html` is Mat and his wife's shared grocery list (matmatera.com/groceries, opened with a private code in the link). Nothing links to it and search engines are told to skip it. It's the one part of the site that isn't static: `functions/api/groceries.js` runs on Cloudflare and keeps the list in a free D1 database named `groceries`, connected by `wrangler.toml`. Its other files are in `assets/groceries/`.
- `care.html` is Mat and his wife's shared care calendar (matmatera.com/care), who comes to help and when. It opens with the grocery list's private code, uses the same database through `functions/api/care.js`, and its files are in `assets/care/`. `functions/alerts.js` sends the phone alerts for both. Nothing links to it and search engines are told to skip it.
- The Design page isn't on the live site yet. It's still in the Claude artifact "Website rebuild takeover" and will be added later.
- If a Drive-sync commit doesn't show up on the live site, any small commit to `main` triggers a fresh Cloudflare deploy.
