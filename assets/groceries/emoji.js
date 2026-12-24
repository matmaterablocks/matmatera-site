// The little picture beside each item. One line per picture, then the words that bring it up.
// Longer phrases win ("peanut butter" beats "butter"), then the word nearest the end ("tomato soup" is soup).
// Plurals are handled. Add words freely.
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
🍒 cherry, raspberry
🍑 peach, nectarine, apricot, plum
🥭 mango, papaya
🍍 pineapple
🥝 kiwi
🍈 melon, cantaloupe, honeydew
🥥 coconut, coconut milk
🥑 avocado, guacamole
🍅 tomato, ketchup, salsa, tomato sauce, tomato paste
🍆 eggplant
🥔 potato
🍠 sweet potato, yam
🌽 corn, polenta, cornmeal
🌶️ hot pepper, jalapeno, jalapeño, chili, hot sauce, sriracha
🫑 pepper, bell pepper
🥒 cucumber, zucchini, squash
🥬 lettuce, spinach, kale, cabbage, chard, arugula, bok choy, greens, celery, romaine, leek
🥦 broccoli, cauliflower
🧄 garlic
🧅 onion, shallot, scallion
🫚 ginger
🫛 pea, green bean, snap pea, edamame, asparagus
🍄 mushroom
🎃 pumpkin
🌿 basil, parsley, cilantro, mint, thyme, rosemary, dill, sage, oregano, herb
🥗 salad, dressing, salad dressing
🫘 bean, lentil, chickpea, hummus
🥜 peanut, nut, peanut butter, almond, cashew, walnut, pecan, almond butter, trail mix
🌰 chestnut
🍞 bread, toast, breadcrumb
🥖 baguette, french bread
🥐 croissant
🥯 bagel
🫓 pita, naan, flatbread
🥨 pretzel
🍔 burger, hamburger, bun
🌭 hot dog, sausage, bratwurst
🌮 taco, taco shell
🌯 tortilla, burrito, wrap
🍕 pizza
🥪 sandwich, cold cut, deli meat, mayo, mayonnaise
🧀 cheese, cheddar, mozzarella, parmesan, feta, cream cheese, brie, ricotta, string cheese
🧈 butter, margarine
🥛 milk, half and half, cream, oat milk, almond milk, soy milk, creamer, heavy cream, buttermilk
🥣 yogurt, yoghurt, cereal, oatmeal, oat, granola, sour cream
🥚 egg
🥓 bacon
🥩 steak, beef, pork, lamb, ground beef, roast
🍖 rib, meat, meatball
🍗 chicken, drumstick, wing
🦃 turkey
🍤 shrimp, prawn
🐟 fish, salmon, cod, haddock, tuna, tilapia, sardine, anchovy
🦞 lobster
🦀 crab
🦪 oyster, clam, mussel, scallop
🍣 sushi, seaweed
🧊 tofu, ice
🍝 pasta, spaghetti, linguine, penne, macaroni, lasagna, pasta sauce, marinara
🍜 noodle, ramen
🍚 rice, quinoa, couscous
🍲 soup, stew, broth, stock, bouillon
🥟 dumpling, ravioli, pierogi
🍟 fries, french fry, tater tot
🥫 can, canned, canned bean, canned tomato
🧂 salt, black pepper, spice, seasoning, cinnamon, cumin, paprika, baking soda, baking powder, ground pepper
🫒 olive
🫙 olive oil, oil, vinegar, soy sauce, mustard, pickle, vanilla, relish
🍯 honey, syrup, maple syrup
🍓 jam, jelly
🥞 pancake, pancake mix, waffle
🌾 flour, wheat, yeast
🍬 sugar, candy, gum
🍫 chocolate, brownie, cocoa, hot chocolate, chocolate chip
🍪 cookie, cracker, graham cracker
🍿 popcorn
🍟 chip, potato chip, tortilla chip
🍩 donut, doughnut
🎂 cake, frosting, cake mix, birthday cake
🧁 cupcake, muffin
🥧 pie, pie crust
🍦 ice cream, popsicle, gelato, sorbet
☕ coffee, espresso, decaf, coffee filter
🍵 tea, matcha
🧃 juice, juice box, cider, apple juice, apple cider
🥤 soda, cola, coke, ginger ale, seltzer, sparkling water, soft drink
💧 water, bottled water
🍺 beer
🍷 wine, red wine, white wine
🧻 toilet paper, paper towel, tissue, napkin, tp
🧼 soap, dish soap, detergent, hand soap, laundry detergent, dishwasher tab
🧽 sponge, scrubber
🧴 shampoo, conditioner, lotion, sunscreen, body wash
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
export function picture(name) {
  const w = plain(name);
  for (let n = Math.min(LONGEST, w.length); n; n--)
    for (let i = w.length - n; i >= 0; i--) { const hit = LOOK.get(w.slice(i, i + n).join(' ')); if (hit) return hit; }
  return '';
}
