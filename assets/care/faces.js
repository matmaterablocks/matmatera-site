// The faces. The two of us are the ones from the grocery list (copies: a change there doesn't reach here); our names come with the calendar, never from this public file.
// Everyone else's is put together from a look: 's<skin>-<hair>-t<hair colour>' and then g for glasses, b for a beard. No look yet: a plain smile in their own colour.
const SKIN = '#f6cfae', LINE = '#3b2a22', BLUSH = '#ee9a86';
export const US = {
  blonde: { label: 'Blonde hair', svg: `<path d="M9 34C5 12 17 5 32 5s27 7 23 29c-1 9 3 14 1 20-7 5-13 3-15-1H23c-2 4-8 6-15 1-2-6 2-11 1-20z" fill="#f4c64e"/><path d="M27 46h10v9H27z" fill="#eebf9b"/><circle cx="32" cy="34" r="17" fill="${SKIN}"/><path d="M14 33C14 18 23 12 33 12c11 0 17 8 17 21-6-2-10-6-12-12-5 7-14 11-24 12z" fill="#ffdb70"/><circle cx="25.5" cy="36" r="2.6" fill="${LINE}"/><circle cx="38.5" cy="36" r="2.6" fill="${LINE}"/><path d="M21.5 31.2q2.5-2.6 6-1.7M42.5 31.2q-2.5-2.6-6-1.7M22.6 35.2l-2.4.6M41.4 35.2l2.4.6" fill="none" stroke="#a8742a" stroke-width="1.7" stroke-linecap="round"/><circle cx="21" cy="41.5" r="3" fill="${BLUSH}"/><circle cx="43" cy="41.5" r="3" fill="${BLUSH}"/><path d="M27.5 42.5c2 4 7 4 9 0" fill="none" stroke="${LINE}" stroke-width="2" stroke-linecap="round"/>` },
  scruffy: { label: 'Short dark hair', svg: `<circle cx="15" cy="36" r="4" fill="#eebf9b"/><circle cx="49" cy="36" r="4" fill="#eebf9b"/><circle cx="32" cy="34" r="17.5" fill="${SKIN}"/><path d="M14.5 35c0 12 7 20.5 17.5 20.5S49.5 47 49.5 35c-2 4-4 6-8 5.5-3-.5-6-1.5-9.5-1.5s-6.5 1-9.5 1.5c-4 .5-6-1.5-8-5.5z" fill="#6b5145"/><path d="M14 33c-3-9 0-15 5-18l-1-5 6 3 3-6 5 5 5-6 2 6 7-2-2 5c6 4 8 10 6 18-2-3-3-6-4-9-9 2-19 2-28 0-1 3-2 6-4 9z" fill="#33241e"/><path d="M21.5 30.2q3-2.4 6.5-1.2M42.5 30.2q-3-2.4-6.5-1.2" stroke="#33241e" stroke-width="2.4" stroke-linecap="round"/><circle cx="25.5" cy="34.5" r="2.4" fill="${LINE}"/><circle cx="38.5" cy="34.5" r="2.4" fill="${LINE}"/><path d="M26.5 45c3 3.5 8 3.5 11 0z" fill="#fff" stroke="${LINE}" stroke-width="1.6" stroke-linejoin="round"/>` },
};
// Everyone's own colour: strong, pale, night.
export const HUES = [['#0f6b7c', '#bfe3ea', '#17606f'], ['#c0392f', '#fbcfc7', '#8a2f29'], ['#2f6d2b', '#cfe6b8', '#33692d'], ['#6a3f98', '#dfd0f3', '#5c3c8c'], ['#b04a08', '#ffd8ab', '#8b4512'], ['#a8326e', '#f9cfe2', '#83305c'], ['#2a5da8', '#cbdcf6', '#2c569a'], ['#8f5300', '#ffe28c', '#775008'], ['#47606e', '#d3dfe5', '#476170'], ['#1d7a5a', '#bdebd6', '#1c6a50']];
export const SKINS = ['#f9d9bf', '#f0c39b', '#dba577', '#bd8153', '#935d3a', '#6a432c'];
const NECK = ['#eebf9b', '#dfae83', '#c68f61', '#a66d42', '#7d4c2e', '#573522'], CHEEK = ['#ee9a86', '#e58d74', '#cf7a5c', '#b0603f', '#a5573d', '#8a4534'];
export const TONES = ['#2b1e1b', '#553527', '#86552f', '#b0562a', '#f0c255', '#b5b2ae', '#efece5'];
const CAP = 'M13.5 34C12 18 21 10.5 32 10.500S52 18 50.5 34c-2-4-3.5-7-5-10-8 3-19 3-27 0-1.5 3-3 6-5 10z', SIDE = 'M13.5 34C13 18 22 11 33 11c11 0 18 8 17.5 23-6-2-10-7-12-13-5 7-14 11.5-25 13z';
// Each: what's behind the head, what's in front. c is the colour of the hair (or the scarf).
const HAIR = {
  none: () => ['', ''],
  short: c => ['', `<path d="${CAP}" fill="${c}"/>`],
  side: c => ['', `<path d="${SIDE}" fill="${c}"/>`],
  bob: c => [`<path d="M10.5 37C8 15 19 7 32 7s24 8 21.5 30c-.3 6-1.5 10-4.5 12H15c-3-2-4.2-6-4.5-12z" fill="${c}"/>`, `<path d="${CAP}" fill="${c}"/>`],
  long: c => [`<path d="M9 34C5 12 17 5 32 5s27 7 23 29c-1 9 2 16 1 23-8 3-13 1-15-3H23c-2 4-7 6-15 3-1-7 2-14 1-23z" fill="${c}"/>`, `<path d="${SIDE}" fill="${c}"/>`],
  bun: c => [`<circle cx="32" cy="9" r="7.5" fill="${c}"/>`, `<path d="${CAP}" fill="${c}"/>`],
  tail: c => [`<path d="M44 14c13-1 17 12 13 25-1.5 5-6 5-6 .5 1.5-9-1-14-9-19z" fill="${c}"/>`, `<path d="${SIDE}" fill="${c}"/>`],
  curls: c => [`<g fill="${c}">${[[14, 24, 8], [21, 14, 8.5], [32, 10.5, 8.5], [43, 14, 8.5], [50, 24, 8], [11.5, 34, 7], [52.5, 34, 7], [13, 43, 6], [51, 43, 6]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>`, `<g fill="${c}"><circle cx="21.5" cy="20.5" r="5.5"/><circle cx="29" cy="18" r="5.5"/><circle cx="37" cy="18.5" r="5.5"/><circle cx="43.5" cy="21.5" r="5"/></g>`],
  round: c => [`<circle cx="32" cy="26" r="23.5" fill="${c}"/>`, `<path d="M14.5 32C15 19 23 14 32 14s17 5 17.5 18c-3-6-6-9-9-10-5 1-12 1-17 0-3 1-6 4-9 10z" fill="${c}"/>`],
  scarf: c => [`<path d="M10 36C7 13 19 6 32 6s25 7 22 30c-.5 8 1 13-3 19-6 5-32 5-38 0-4-6-2.5-11-3-19z" fill="${c}"/>`, `<path d="M13 37C12 18 21 10 32 10s20 8 19 27c-2.5-9-7-16-19-16S15.5 28 13 37z" fill="${c}"/><path d="M15.5 26C18 18 25 15 32 15s14 3 16.5 11" fill="none" stroke="#0002" stroke-width="2"/>`],
};
export const HAIRS = Object.keys(HAIR), HAIR_NAMES = { none: 'No hair', short: 'Short', side: 'Swept to the side', bob: 'Bob', long: 'Long', bun: 'Bun', tail: 'Ponytail', curls: 'Curls', round: 'Full and round', scarf: 'Head scarf' };
export const readLook = look => { const m = /^s(\d)-([a-z]+)-t(\d)-?([gb]*)$/.exec(look || ''); return m && HAIR[m[2]] && SKINS[m[1]] && TONES[m[3]] ? { skin: +m[1], hair: m[2], tone: +m[3], glasses: m[4].includes('g'), beard: m[4].includes('b') } : null; };
export const writeLook = l => `s${l.skin}-${l.hair}-t${l.tone}${l.glasses || l.beard ? '-' : ''}${l.glasses ? 'g' : ''}${l.beard ? 'b' : ''}`;
const eyes = (line = LINE) => `<circle cx="25.5" cy="35.5" r="2.5" fill="${line}"/><circle cx="38.5" cy="35.5" r="2.5" fill="${line}"/>`, smile = (line = LINE) => `<path d="M26.5 43c2.5 4 8.5 4 11 0" fill="none" stroke="${line}" stroke-width="2" stroke-linecap="round"/>`;
const MARKS = { // what they do, on a small badge
  nurse: '<path d="M12 6.500v11M6.5 12h11" stroke="#fff" stroke-width="4" fill="none"/>',
  doctor: '<path d="M7.5 5.500v4a4 4 0 0 0 8 0v-4M11.5 13.500v1.500a3 3 0 0 0 6 0v-1" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round"/><circle cx="17.5" cy="12.8" r="1.9" fill="#fff"/>',
};
export function draw(p, badge = true) {
  const [strong, pale] = HUES[p.hue] || HUES[0], l = readLook(p.look); let s;
  if (!l) s = `<circle cx="32" cy="33" r="21" fill="${strong}"/><circle cx="25" cy="30" r="2.8" fill="#fff"/><circle cx="39" cy="30" r="2.8" fill="#fff"/><path d="M23.5 38.500c3.5 6.5 13.5 6.5 17 0" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/>`;
  else {
    const line = l.skin > 3 ? '#1f130e' : LINE, c = l.hair === 'scarf' ? strong : TONES[l.tone], [behind, front] = HAIR[l.hair](c), skin = SKINS[l.skin];
    s = behind + `<path d="M26.5 46h11v9.500h-11z" fill="${NECK[l.skin]}"/>` + (['short', 'side', 'none', 'bun', 'tail'].includes(l.hair) ? `<circle cx="15" cy="36.5" r="3.6" fill="${NECK[l.skin]}"/><circle cx="49" cy="36.5" r="3.6" fill="${NECK[l.skin]}"/>` : '')
      + `<circle cx="32" cy="34" r="17" fill="${skin}"/>` + (l.beard ? `<path d="M15 35.500C15 47 21.5 54 32 54s17-7 17-18.500c-2 4-4 5.5-8 5-3-.5-6-1.5-9-1.500s-6 1-9 1.500c-4 .5-6-1-8-5z" fill="${TONES[l.tone]}"/><path d="M27 44c2.5 2.6 7.5 2.6 10 0z" fill="#fff"/>` : '')
      + front + eyes(line) + `<path d="M21.8 31q2.6-2.2 6-1.300M42.2 31q-2.6-2.2-6-1.3" fill="none" stroke="${l.tone > 3 ? '#8a7055' : TONES[l.tone]}" stroke-width="1.8" stroke-linecap="round"/>`
      + (l.beard ? '' : `<circle cx="21.5" cy="41" r="2.8" fill="${CHEEK[l.skin]}"/><circle cx="42.5" cy="41" r="2.8" fill="${CHEEK[l.skin]}"/>` + smile(line))
      + (l.glasses ? `<g fill="#fff3" stroke="${line}" stroke-width="1.8"><circle cx="25" cy="35.5" r="5.6"/><circle cx="39" cy="35.5" r="5.6"/><path d="M30.6 35c1-.9 1.8-.9 2.8 0" fill="none"/></g>` : '');
  }
  return s + (badge && MARKS[p.kind] ? `<g transform="translate(42 42)"><circle cx="12" cy="12" r="11" fill="${strong}" stroke="${pale}" stroke-width="2"/>${MARKS[p.kind]}</g>` : '');
}
