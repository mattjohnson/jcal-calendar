// Words for Hangman and Spell It: [word, picture, what kind of thing it is]. Only pictures nobody would call something else.
const list = (kind, text) => text.split(' ').map((pair) => { const [word, emoji] = pair.split(':'); return [word, emoji, kind]; });
export const WORDS = {
  easy: [
    ...list('An animal', 'CAT:🐱 DOG:🐶 PIG:🐷 COW:🐮 FOX:🦊 BEE:🐝 ANT:🐜 OWL:🦉 BAT:🦇 FROG:🐸 FISH:🐟 BEAR:🐻 LION:🦁 DUCK:🦆 CRAB:🦀'),
    ...list('Something to eat', 'EGG:🥚 CORN:🌽 PEAR:🍐 CAKE:🎂 TACO:🌮'),
    ...list('Something outside', 'SUN:☀️ TREE:🌳 MOON:🌙 STAR:⭐'),
    ...list('Something you use', 'KEY:🔑 BED:🛏️ BOOK:📖 BELL:🔔 SOCK:🧦'),
    ...list('Something that goes', 'BUS:🚌 CAR:🚗'),
  ],
  medium: [
    ...list('An animal', 'TIGER:🐯 HORSE:🐴 MOUSE:🐭 PANDA:🐼 KOALA:🐨 SNAKE:🐍 ZEBRA:🦓 SHARK:🦈 WHALE:🐳 MONKEY:🐵 RABBIT:🐰 TURTLE:🐢 SPIDER:🕷️'),
    ...list('Something to eat', 'APPLE:🍎 LEMON:🍋 PIZZA:🍕 BANANA:🍌 CARROT:🥕 CHERRY:🍒 COOKIE:🍪 CHEESE:🧀'),
    ...list('Something that goes', 'TRAIN:🚂 ROCKET:🚀 TRUCK:🚚'),
    ...list('Something you use', 'CLOCK:🕰️ GUITAR:🎸 PENCIL:✏️ CAMERA:📷'),
    ...list('Someone from a story', 'GHOST:👻 ROBOT:🤖 WIZARD:🧙'),
  ],
  hard: [
    ...list('An animal', 'OCTOPUS:🐙 PENGUIN:🐧 UNICORN:🦄 ELEPHANT:🐘 KANGAROO:🦘 HEDGEHOG:🦔 FLAMINGO:🦩 SQUIRREL:🐿️ BUTTERFLY:🦋 CROCODILE:🐊 DINOSAUR:🦕'),
    ...list('Something to eat', 'PRETZEL:🥨 POPCORN:🍿 AVOCADO:🥑 BROCCOLI:🥦 HAMBURGER:🍔 PINEAPPLE:🍍 STRAWBERRY:🍓 WATERMELON:🍉'),
    ...list('Something outside', 'RAINBOW:🌈 VOLCANO:🌋 TORNADO:🌪️ SNOWFLAKE:❄️ SUNFLOWER:🌻'),
    ...list('Something that goes', 'TRACTOR:🚜 BICYCLE:🚲 HELICOPTER:🚁'),
    ...list('Something you use', 'UMBRELLA:☂️ BACKPACK:🎒 TELESCOPE:🔭 MICROSCOPE:🔬'),
  ],
};
