// The little picture beside each item. One line per picture, then the words that bring it up.
// Longer phrases win ("peanut butter" beats "butter"), then the word nearest the end ("tomato soup" is soup).
// Plurals are handled. Add words freely.
// A line that starts with a name, such as chips/🍟, uses our own drawing from art.js; the emoji after the slash is for the widget.
const PICTURES = `
🥕 carrot
🍎 apple, applesauce, apple sauce
🍏 green apple, granny smith
🍐 pear
🍊 orange, clementine, tangerine, mandarin, grapefruit, orange juice
🍋 lemon, lemonade
🍋‍🟩 lime
🍌 banana, plantain
🍉 watermelon
🍇 grape, raisin
🍓 strawberry
🫐 blueberry, blackberry, berry, cranberry
🍒 cherry
raspberry/🍓 raspberry
fruitcup/🍓 fruit, fruit combo, fruit cup, fruit salad, fruit tray, mixed fruit, cut fruit
🍑 peach, nectarine, apricot, plum
🥭 mango, papaya
🍍 pineapple
🥝 kiwi
🍈 melon, cantaloupe, honeydew
🥥 coconut, coconut milk, coconut water
🥑 avocado, guacamole
🍅 tomato, salsa
grapetomatoes/🍅 grape tomato, cherry tomato
tomatocan/🥫 tomato paste, crushed tomato, diced tomato, canned tomato, tomato can, tomato sauce
🍆 eggplant
🥔 potato
🍠 sweet potato, yam
🌽 corn, polenta, cornmeal
🌶️ hot pepper, jalapeno, jalapeño, chili, chile, hot sauce, sriracha, crushed red pepper, red pepper flake
🫑 pepper, bell pepper, green pepper, stuffed pepper, stuff pepper
redpepper/🫑 red pepper, red bell pepper, sweet pepper, mini pepper
orangepepper/🫑 orange pepper, orange bell pepper
yellowpepper/🫑 yellow pepper, yellow bell pepper
🥒 cucumber
zucchini/🥒 zucchini, squash, courgette
🥬 lettuce, spinach, kale, cabbage, chard, arugula, bok choy, greens, romaine, leek, brussels sprout
celery/🥬 celery
radish/🥬 radish, turnip
beet/🍠 beet
🥦 broccoli, frozen vegetable, vegetable, veggie
cauliflower/🥦 cauliflower
🧄 garlic
🧅 onion, shallot
scallion/🧅 scallion, green onion, spring onion
🫚 ginger
greenbeans/🫛 green bean, string bean
🫛 pea, snap pea, edamame
asparagus/🌿 asparagus
🍄 mushroom
🎃 pumpkin
🌿 basil, parsley, cilantro, mint, thyme, rosemary, dill, sage, oregano, herb
🥗 salad, dressing, salad dressing, salad vegetable, salad mix
hamsalad/🥗 ham salad
delitub/🥗 chicken salad, tuna salad, egg salad, potato salad, macaroni salad, pasta salad, seafood salad, coleslaw
🫘 bean, lentil, chickpea, chick pea, hummus
🥜 peanut, nut, peanut butter, almond, cashew, walnut, pecan, almond butter, trail mix
🌰 chestnut
🍞 bread, toast, crouton
rolls/🍞 roll, dinner roll, snowflake roll, biscuit
crumbs/🍞 panko, breadcrumb, bread crumb
🥖 baguette, french bread
🥐 croissant, cinnamon roll, crescent roll
🥯 bagel
🫓 pita, naan, flatbread
🥨 pretzel
🍔 burger, hamburger, bun
🌭 hot dog
sausage/🌭 sausage, bratwurst, kielbasa, chorizo, linguica, chourico, andouille
🌮 taco, taco shell
🌯 tortilla, burrito, wrap
🍕 pizza
🥪 sandwich, cold cut, deli meat
mayo/🥪 mayo, mayonnaise
🧀 cheese, cheddar, mozzarella, parmesan, feta, cream cheese, brie, ricotta, string cheese
🧈 butter, margarine
whippedcream/🍦 whipped cream, cool whip
🥛 milk, half and half, cream, oat milk, almond milk, soy milk, creamer, heavy cream, buttermilk
yogurt/🥣 yogurt, yoghurt, chobani
cheerios/🥣 cheerios, honey nut cheerios
🥣 cereal, oatmeal, oat, granola, sour cream
🥚 egg
🥓 bacon
🥩 steak, beef, pork, lamb, roast
groundmeat/🥩 ground beef, hamburg, hamburger meat, ground pork, ground meat, ground chicken, ground turkey
🍖 rib, meat, meatball
ham/🍖 ham, ham steak, sliced ham, prosciutto
🍗 chicken, drumstick, wing
🦃 turkey
🍤 shrimp, prawn
🐟 fish, salmon, cod, haddock, tuna, tilapia, sardine, anchovy
🦞 lobster
🦀 crab
🦪 oyster, clam, mussel, scallop
🍣 sushi, sushi roll, seaweed
🧊 ice, ice cube
tofu/🧊 tofu
🍝 pasta, spaghetti, linguine, penne, macaroni, gnocchi
rotini/🍝 rotini, fusilli, tricolor pasta
lasagna/🍝 lasagna, lasagna noodle
sauce/🍝 pasta sauce, marinara, marinara sauce, spaghetti sauce
🍜 noodle, ramen
🍚 rice, quinoa, couscous
🍲 soup, stew, chowder, clam chowder
broth/🍲 broth, stock
bouillon/🍲 bouillon
miso/🍲 miso
🍱 meal, big meal, small meal, prepared meal, frozen dinner, dinner
🥟 dumpling, ravioli, pierogi, egg roll, spring roll
🍟 fries, french fry, tater tot
🥫 can, canned, canned bean, canned tomato
🧂 salt, black pepper, spice, seasoning, cinnamon, cumin, paprika, baking soda, baking powder, ground pepper
🫒 olive, caper
oil/🫙 olive oil, oil, vinegar, balsamic, soy sauce, vanilla
mustard/🫙 mustard
ketchup/🍅 ketchup
pickles/🫙 pickle, relish
🍯 honey, syrup, maple syrup
jam/🍓 jam, jelly, preserve, marmalade
🥞 pancake, pancake mix, waffle
🌾 flour, wheat, yeast
🍬 sugar, candy, gum, fruit snack
🍫 chocolate, brownie, cocoa, hot chocolate, chocolate chip
🍪 cookie
cheesecracker/🧀 cheese zit, cheez-it, cheez it, cheese it, cheese cracker
crackers/🍪 cracker, graham cracker, saltine
🍘 rice cake, rice cracker
🍿 popcorn
chips/🍟 chip, potato chip
tortillachips/🌮 tortilla chip, corn chip, nacho
🍩 donut, doughnut
🍰 dessert, cheesecake, pastry, tiramisu, shortcake
🍮 jello, flan, custard, vanilla pudding
pudding/🍮 pudding
🎂 cake, small cake, frosting, cake mix, birthday cake
🧁 cupcake, muffin
🥧 pie, pie crust
🍦 ice cream, popsicle, gelato, sorbet
🍹 ghia, aperitif, cocktail, mocktail, mixer
☕ coffee, espresso, decaf, coffee filter
🍵 tea, matcha, kombucha
🧃 juice, juice box, cider, apple juice, apple cider
🥤 soda, cola, coke, ginger ale, soft drink
seltzer/🥤 seltzer, polar, polar seltzer, seltzer water, soda water, tonic water, mineral water, sparkling water, club soda, tonic
waterbottle/💧 water, bottled water, water bottle, poland spring, poland spring water
waterjug/💧 distilled water, spring water, gallon water
powerade/🥤 powerade, power ade
sportdrink/🥤 vitamin water, vitaminwater, gatorade, sports drink
🍺 beer
🍷 wine, red wine, white wine
🧻 toilet paper, toilet roll, toilet tissue, bath tissue, tp
tissuebox/🤧 tissue, tissue box, facial tissue, face tissue, kleenex
napkins/🧻 napkin
papertowels/🧻 paper towel
🍽️ paper plate, plate
🧼 soap, dish soap, hand soap, dishwasher tab
detergent/🧼 detergent, laundry detergent
🧽 sponge, scrubber
🧴 shampoo, conditioner, lotion, sunscreen, body wash, deodorant
🪥 toothbrush, toothpaste, floss, mouthwash
🪒 razor, shaving cream
🩹 bandaid, band-aid, bandage
💊 vitamin, medicine, ibuprofen, tylenol, advil, aspirin
🗑️ trash bag, garbage bag
🧺 laundry, dryer sheet, bleach
🧹 broom, cleaner, windex
🔋 battery
💡 light bulb, bulb
🕯️ candle
💐 flower
🐱 cat food, cat litter, litter, cat treat
🐶 dog food, dog treat
👶 diaper, wipe
🎁 gift, wrapping paper
📦 foil, plastic wrap, ziploc, parchment paper, sandwich bag, freezer bag
`;
const ONE = w => w.length < 4 ? w.replace(/^(egg|nut|pea|can|rib|oat)s$/, '$1')
  : w.replace(/(ch|sh|x|ss)es$/, '$1').replace(/ies$/, m => /^(cookies|brownies|pies|smoothies)$/.test(w) ? 'ie' : 'y').replace(/(tomato|potato|mango)es$/, '$1').replace(/(?<!s)s$/, '');
const plain = s => s.toLowerCase().split(/[^\p{L}\p{N}-]+/u).filter(Boolean).map(ONE);
const LOOK = new Map(), LONGEST = 3;
for (const line of PICTURES.trim().split('\n')) {
  const cut = line.indexOf(' ');
  for (const words of line.slice(cut + 1).split(',')) LOOK.set(plain(words).join(' '), line.slice(0, cut));
}
// A slip such as "carots" still finds its picture: as a last try, doubled letters count once.
const loose = s => s.replace(/(.)\1/g, '$1'), LOOSE = new Map([...LOOK].map(([k, v]) => [loose(k), v]));
function find(w, book) {
  for (let n = Math.min(LONGEST, w.length); n; n--)
    for (let i = w.length - n; i >= 0; i--) { const hit = book.get(w.slice(i, i + n).join(' ')); if (hit) return hit; }
  return '';
}
function look(name) {
  // What's in brackets, or after "not", "with" or "or similar", only counts if the rest says nothing: "sliced ham, not honey" is ham.
  const main = plain(name.replace(/\(.*?\)/g, ' ').replace(/(\bnot\b|\bwith\b|\bw\/).*/i, '')), all = plain(name);
  return find(main, LOOK) || find(all, LOOK) || find(main.map(loose), LOOSE);
}
export const picture = name => look(name).split('/').at(-1); // always an emoji, or nothing
export const drawn = name => { const [a, b] = look(name).split('/'); return b ? a : ''; }; // the name of our own drawing, if there is one
export const words = PICTURES.trim().split('\n').flatMap(l => l.slice(l.indexOf(' ')).split(/[^\p{L}-]+/u)).filter(w => w.length > 2); // for the spelling suggestions
