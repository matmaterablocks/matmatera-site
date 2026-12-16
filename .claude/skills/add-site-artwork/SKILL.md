---
name: add-site-artwork
description: Use when Mat wants new artwork added to matmatera.com from his Google Drive (matmatera-incoming, or prepped photos waiting in matmatera-art-storage), or a piece's title, medium or section fixed on the live site.
---

# Add artwork to matmatera.com

The site is a static site in the GitHub repo `matmaterablocks/matmatera-site`, deployed by Cloudflare Pages on every push to `main`. Read the repo's `CLAUDE.md` first: it holds Mat's standing decisions. Explain things to Mat in plain terms; he often works from his phone.

New art comes in through the Google Drive folder **matmatera-incoming** (id `1qGs_Nl1mpDiwOGNgOJX0vH9qZYxbTwPT`). Its subfolders set the section and default medium:

| Subfolder | Section | Default medium | Folder id |
|---|---|---|---|
| Paintings | `#oils` | Oil on wood | `1XD3YBtp3F2lahu2pp6GfRkky0vJyLeoG` |
| Pastels | `#pastels` | Oil pastel | `1hnOwjpNznExA7wYMebP5UCUYet498Ec2` |
| Drawings | `#charcoal` | Charcoal | `1bSPsP5ygW-U9MBiVsA3GqF5qgN-ilskj` |
| Digital | `#digital` | Digital | `1O_vYZVr9BP_Jc3xPMvALOTOTVNLY24Os` |

The file name is the title (an all-lowercase hyphenated name becomes Title Case), and a short one-line Drive description on the image overrides it. The workflow `.github/workflows/publish-art.yml` publishes what it finds and moves the files to `processed`.

## 1. Get the images into the incoming folders
- **Mat dropped them himself** (from his phone): nothing to move. Check the names with the Drive connector (`search_files` with the folder id as parent) and ask for any title or section he hasn't given.
- **Prepped photos in matmatera-art-storage** (the `Ready` subfolders, made by `scripts/prep_photo.py` as `CLAUDE.md` describes): move each file into the matching incoming subfolder with `update_file` and `parentId`, **only once Mat says to publish**. Moving a file into matmatera-incoming publishes it. The Drive connector can only move files it created, so skip any with `canMoveItemWithinDrive` false and tell Mat which.

## 2. Run the sync now
Don't wait for the hourly run:

```bash
gh api -X POST repos/matmaterablocks/matmatera-site/actions/workflows/publish-art.yml/dispatches -f ref=main
```

Wait for the run to finish (`gh api repos/matmaterablocks/matmatera-site/actions/runs?per_page=1`), then `git pull origin main` and confirm the commit "Auto-publish new artwork from Google Drive".

## 3. Check titles, mediums and names
- Check `data-title` and `data-medium` of each new `<figure>` in `index.html`. Fix a wrong one in `data-title`/`data-medium`, the caption spans and the alt text, never in file paths.
- Medium rules from `CLAUDE.md` (every pastel is "Oil pastel"; most figure drawings are pencil). Ask Mat when a drawing's medium isn't clear.
- A new work whose file name matches an existing one in another section would share its picks. Rename the new files (`git mv` all sizes) and tell Mat.
- Watch for duplicate titles and mention a clash.
- Commit, push to `main`, and check the page at phone and desktop width, light and dark.

## 4. Add the new works to the picking page
Mat's private "Artwork picking" page (artifact slug `06420370-c2b7-4e73-b229-d390b44a5270`) is where he stars, orders, holds and renames works.
- Add an entry per new work to its `works.json`: `{id, s, t, m, sold, top, c, w, h}`. `id` is the file stem, `s` the section name, `c` the `--c` loading colour, `w`/`h` the thumbnail size.
- Add a thumbnail per work as `t/<id>.webp`, 480px on the long edge.
- Publish only those files with `publish_files` (it keeps the rest). Never re-upload thumbnails you didn't make for this batch.

## 5. Guess each new work's subject
Mat wants a first-pass subject on every new piece, which he can change later on the picking page.
- Look at each new image and choose **Landscape**, **Still Life** or **Figure**:
  - Landscape: outdoor scenes, streets, buildings, and room interiors (Kitchen is Landscape).
  - Still Life: objects, food, cans, bottles, fruit.
  - Figure: people, portraits, figure drawings, and cats or any other animal as the subject.
- Read the page's `picks` collection first (`db_list`). Never change a subject Mat already set; keep his other fields (stars, holds, titles).
- Write the guess with `db_write` `merge` on `picks/<id>`: `{id, g: "<subject>", at: <now in ms>}` (with `ifVersion` for a document that exists).
- Don't push the guesses to the site yourself unless Mat asks. They go live with his next **Push changes** press, together with anything else he has changed on the page.

## 6. Wrap up
Tell Mat in a few sentences:
- which pieces went live, in which section and under what titles;
- your subject guesses, grouped, and any you weren't sure of (for example an interior with an animal in it);
- that he can change them on the picking page and press Push changes.
