# Exhibition bar (parked)

The slim bar at the top of the site that announces a show, and the card it opens. Taken down on December 22, 2026,
after Think Small at Bromfield Gallery ended (December 20). The three pieces below are exactly as they were live.

Only the markup was removed. The styles (`artwork.css`: `.show-line`, `.show-pop`, `.show-card`, `--strip-h`; the bar
colour is `--strip` in `styles.css`) and the behaviour (`site.js`: "The current show") are still in place and do
nothing while the markup is absent. **Don't delete them as unused code.**

## To turn it back on for a new show

1. Paste piece 1 into `index.html` and piece 3 into `info.html`, each right after the "Skip to content" link.
2. Paste piece 2 into `index.html`, right before the `site.js` script tag near the end.
3. Change the show's details in all three: name, gallery, city, dates and links. In pieces 1 and 3 that includes the
   `aria-label`, and the month appears twice (`w-long` and `w-short`). In piece 2 also change the address, hours and
   reception.
4. Set `data-until` in pieces 2 and 3 to the day AFTER the last day (`2026-12-21` for a show ending December 20).
   The bar and card then hide by themselves.
5. In piece 2, "Back to Artwork" opens one painting in the large view. Point both its `href` and `data-work` at the
   image of a work in the new show.
6. Add the show to the top of the exhibition list in `info.html` as the `li.next` entry (large type, tinted block), and
   take `class="next"` off the show before it. While it is coming up or on view it can also carry its dates and a label:
   `data-from` and `data-until` on the `<li>`, plus `<span class="v">dates</span><span class="when">Upcoming</span>`.
   `site.js` changes the label to "On view" and hides it afterwards. Remove the dates once the show ends.
7. Check phone and desktop widths in light and dark, then push to `main`. `scripts/bust_cache.py` is only needed if
   the CSS or JS changed too.

## Piece 1: the bar, front page (`index.html`)

```html
<aside class="show-line" aria-label="Exhibition"><a class="show-open" href="https://www.bromfieldgallery.com/" rel="noopener" aria-haspopup="dialog" aria-label="Exhibition: Think Small, Bromfield Gallery, Boston, December 2–20, 2026. View details"><span class="show-k">Exhibition</span><span class="show-more" aria-hidden="true"><span class="show-name">Think Small</span><span class="show-gal"><span class="show-sep">·</span>Bromfield Gallery<span class="show-city">, Boston</span></span><span class="show-sep">·</span><span class="show-when"><span class="w-long">December</span><span class="w-short">Dec</span> 2–20<span class="show-year">, 2026</span></span></span><span class="show-view" aria-hidden="true">View</span></a></aside>
```

## Piece 2: the card the bar opens (`index.html`)

```html
<dialog class="show-pop" id="show" aria-labelledby="show-h" data-until="2026-12-21">
<div class="show-card" tabindex="-1" autofocus>
<button class="show-close" type="button" aria-label="Close"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20"/><path d="M15 15l14 14M29 15L15 29"/></svg></button>
<h2 id="show-h">Exhibition</h2><p class="show-title">Think Small</p><p class="show-place">Bromfield Gallery</p><p>450 Harrison Ave, Boston</p><dl class="show-facts"><div><dt>Dates</dt><dd>December 2–20, 2026</dd></div><div><dt>Hours</dt><dd>Wednesday–Sunday, 12–5</dd></div><div><dt>Reception</dt><dd>Friday, December 4, 6–8 PM</dd></div></dl>
<p class="show-links"><a href="https://www.bromfieldgallery.com/" rel="noopener">bromfieldgallery.com</a><a class="show-go" href="assets/paintings/donuts.webp" data-work="assets/paintings/donuts.webp">Back to Artwork</a></p>
</div>
</dialog>
```

## Piece 3: the bar, Info page (`info.html`)

```html
<aside class="show-line" data-until="2026-12-21" aria-label="Exhibition"><a class="show-open" href="/#show" aria-label="Exhibition: Think Small, Bromfield Gallery, Boston, December 2–20, 2026. View details"><span class="show-k">Exhibition</span><span class="show-more" aria-hidden="true"><span class="show-name">Think Small</span><span class="show-gal"><span class="show-sep">·</span>Bromfield Gallery<span class="show-city">, Boston</span></span><span class="show-sep">·</span><span class="show-when"><span class="w-long">December</span><span class="w-short">Dec</span> 2–20<span class="show-year">, 2026</span></span></span><span class="show-view" aria-hidden="true">View</span></a></aside>
```
