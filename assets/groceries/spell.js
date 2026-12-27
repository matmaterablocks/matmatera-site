// Tidies what's typed: capitals, and a gentle spelling suggestion. It only ever suggests: the item is added as typed,
// because an odd word can be a real thing (Ghia). Add words freely; a word listed here is never questioned.
const NAMES = `Annie's Caesar Cheez-It Cheez-Its Lee’s Barilla Bertolli Bonne Boursin Cabot Campbell's Cheerios Chex Chobani Clorox Colgate Crest Dawn DiGiorno Dijon Doritos Dove Eggo Fage Folgers
 Ghia Goya Greek Hellmann's Heinz Hershey's Hillshire Italian Jell-O Kalamata Kashi Kayem Kellogg's Keebler Kleenex Kraft Lay's Lactaid Mexican Nutella Oreo Oreos Ortega
 Pam Pepperidge Perrier Powerade Powerades Gatorade Philadelphia Polish Polar Poland Portuguese Prego Pringles Progresso Quaker Rao's Ritz Siggi's Skippy Stonyfield Swiss Tide Tostitos Triscuits Tropicana
 Tylenol Velveeta Wheaties Windex Worcestershire Ziploc French Spanish Asian Thai Indian`.split(/\s+/);
const MORE = `about added aged also amount and any apple aluminum artichoke assorted baby bag bagged bags baked barley bars basket big birthday bite black bleached blend block blue boil boiled
 bone boneless bottle bottles bouillon bowl bowls box boxed boxes break breakfast breast breasts broken brown buns bunch bunches bundle caesar caffeine can canned cans canola carton cartons case chai chip chipotle
 chives chocolate chopped chunk chunks chunky classic clean clove cloves coarse coat cobbler coconut cold colored combo container cooked cooking cool cotton count country cracked creamy crisp crispy crumbled crunchy
 crushed cube cubed cubes cup cups cured curry curly cutlets daily dairy dark date dates decaf deli diced diet dinner dish dishwasher double dough dozen dried drink drinks dry each earl either elbow empty enough
 evaporated even everything extra eye family farm farms fat fennel fermented fig figs fillet fillets filling filter filters fine fire firm flakes flat flavor flavored flour foil food formula fresh fridge frosting
 frozen fruit full garden gallon gift giant gluten golden good grade grain grass grated gravy green grey grill grilled grocery ground half halves hand hard hazelnut head heads healthy heart hearts heavy herbal hot horseradish house
 iced icing instant iron jack jalapeño jar jars jasmine juice jumbo just kidney kind king kitchen large layer lean leaf leaves leftover light like lime link links liquid liter little loaf local long loose low lunch
 lunchmeat main make many matches maybe meal meals meats medium mild mini mixed mix molasses monterey more nacho natural navy need never nonfat nonstick notes nutmeg oat only orange organic original other oven pack package packages
 packet packets packs pads pan panko paper parchment part party paste pastry pearl peel peeled pepperoni perfume piece pieces pink pint pinto pita plain plastic plate plates please plus poppy pork portobello pound pounds powder powdered
 precooked premium pressed protein provolone pulled puree purple quart quick radicchio ranch rainbow raw ready reduced refill refills refried regular reusable rib ripe roast roasted roll rolled romano rosé round russet rutabaga rye saffron salted
 sauerkraut scented scrub sea seasoned seed seeded seedless seeds seedy sesame shallot sharp shaved shell shells short shredded side silver similar single size skim skin skinless skinny slice sliced slices slicing small smoked smoky smooth
 smoothie snack snacks snowflake sodium soft some sour sourdough soy spaghetti sparkling spears special spicy split spray spread sprinkles sprouted sprouts square squares squash starter steamed stevia stew stick sticks stock
 straight straws string strip strips strong stuff stuffed stuffing style sugar sunflower sweet sweetened swiss syrup tablets tahini take tall tangy tart tarragon taste tender tenderloin tenders than that them then there these thick thigh thighs thin
 this tiny tomatillo toasted toilet topping total travel triangle triple truffle tube tubs tray turmeric turnip twist two unbleached unsalted unscented unsweetened vegan vegetarian veggies very virgin wafer warm wasabi watercress wax wedges wheat whey
 whip whipped white whole wide wild wing wings winter without wood wraps yellow year yolk your zero zest zesty tricolor tricolored three four five six seven eight nine ten twelve honeycrisp gala fuji mcintosh macintosh cortado endive jicama
 okra persimmon pomegranate prune prunes daikon lychee passion guava kumquat plantains tempeh seitan falafel tzatziki pesto alfredo bolognese gouda havarti muenster gruyere manchego halloumi burrata mascarpone cotija asiago pepperjack
 salami bologna pastrami capicola mortadella soppressata pancetta veal duck venison bison swordfish halibut trout mackerel herring calamari squid octopus flounder sole bass ravioli tortellini orzo farfalle rigatoni ziti fettuccine
 bourbon vodka tequila whiskey champagne prosecco kefir lassi cardamom coriander fenugreek allspice cloves marjoram chervil lavender eucalyptus better don't tab tabs choc bath bubble yerba mate nori tamari cough drop drops similar anything something ones con non lite gum gummy gummies mop bucket hose bulb bulbs plant plants bird fish ham hams egg eggs pea peas gel balm floss swab swabs pill pills eucalypt incense magazine newspaper stamps envelope envelopes tape glue scissors pens pencils`.split(/\s+/);
// Heard or typed as one thing, meant as another.
const PHRASES = [[/\b(?!sourdough\b)s[aeiouwr]*r[a-z]{0,6}[ -]?d(ou?gh?|oe?h?|ow)\b|\bs[aou]+[a-z]{0,3}gh[ -]?dough\b/i, 'sourdough'], [/\bcheese zits?\b|\bcheez its?\b|\bcheese its\b/i, 'Cheez-Its'], [/\bice cre[ae]?me?\b(?<!ice cream)/i, 'ice cream']];

const cap = w => w.replace(/^./u, c => c.toUpperCase()), low = w => w.toLowerCase().replace(/’/g, "'");
const PROPER = new Map(NAMES.map(n => [low(n), n]));
const WORD = /\p{L}[\p{L}'’-]*/gu;
const plurals = w => [w, /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : /(s|x|ch|sh)$/.test(w) || /^(tomat|potat|mang)o$/.test(w) ? w + 'es' : w + 's'];
let WORDS = new Set();
// `words`: the ones that pictures are found by.
export function teach(words) { WORDS = new Set([...words, ...MORE].map(low).flatMap(plurals).concat([...PROPER.keys()])); }

// The list's one standard: a capital on the first word, small letters after it. Names keep theirs, and so do short capitals such as
// NA or BBQ and words we don't know (likely a brand).
export function capitals(name) {
  const shout = /\p{L}{4,}/u.test(name) && name === name.toUpperCase();
  return cap((shout ? name.toLowerCase() : name).replace(WORD, w => PROPER.get(low(w)) || (/^\p{Lu}\p{Ll}/u.test(w) && WORDS.has(low(w)) ? low(w) : w)));
}

// Letters to change, add, drop or swap to get from a to b; gives up past 3.
function apart(a, b) {
  if (Math.abs(a.length - b.length) > 3) return 9;
  let two = [], one = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], two[j - 2] + 1);
    }
    two = one; one = row;
  }
  return one[b.length];
}
// `ours`: words already in the list's own items, never questioned.
export function suggestion(name, ours = new Set()) {
  let out = name;
  for (const [from, to] of PHRASES) out = out.replace(from, to);
  out = out.replace(WORD, w => {
    const l = low(w), bare = l.replace(/'s$/, '');
    if (l.length < 4 || w === w.toUpperCase() || WORDS.has(l) || WORDS.has(bare) || ours.has(l) || l.split('-').every(p => p.length < 4 || WORDS.has(p))) return w;
    let best = null, least = 9;
    for (const c of WORDS) {
      if (c[0] !== l[0] || c.length < 4) continue;
      const d = apart(l, c);
      if (d > (l.length > 8 ? 3 : l.length > 5 ? 2 : 1)) continue;
      const score = d + (l.endsWith('s') === c.endsWith('s') ? 0 : 1.5) + Math.abs(l.length - c.length) / 10;
      if (score < least) { least = score; best = c; }
    }
    return best ? PROPER.get(best) || (w[0] === l[0] ? best : cap(best)) : w;
  });
  out = capitals(out);
  return low(out) === low(name) ? '' : out;
}
