// Doodle Duel's board and words. No page code, for the tests.
export const FINISH = 24;
export const KINDS = { who: ['Person, place or animal', '#ffce3a'], thing: ['Object', '#4cc9f0'], action: ['Action', '#ff9a3d'], tricky: ['Difficult', '#86c943'] };
export const kindAt = (square) => Object.keys(KINDS)[square % 4];
export const newGame = () => ({ at: [0, 0], turn: 0 });
// After a word: a team that got it moves by its roll and goes again; a miss (no roll) passes the turn. First to the end wins, no exact roll needed.
export const next = ({ at, turn }, roll) => (roll ? { at: at.map((n, i) => (i === turn ? Math.min(FINISH, n + roll) : n)), turn } : { at, turn: 1 - turn });

const list = (text) => text.split(',').map((w) => w.trim());
const easy = {
  who: list('cat, dog, pig, cow, bee, frog, fish, bear, lion, duck, crab, snake, zebra, shark, whale, monkey, rabbit, turtle, spider, giraffe, elephant, penguin, dinosaur, butterfly, snowman, ghost, robot, pirate, clown, baby, king, mermaid, farm, beach, school, zoo, castle, playground, the moon, Santa'),
  thing: list('egg, corn, cake, taco, apple, pizza, banana, carrot, cookie, ice cream, key, bed, book, bell, sock, hat, shoe, bus, car, train, rocket, truck, boat, airplane, bike, clock, guitar, pencil, tree, star, sun, rainbow, flower, balloon, kite, umbrella, chair, door, ladder, toothbrush'),
  action: list('sleep, run, jump, swim, eat, cry, laugh, dance, sing, kick, throw, climb, wave, fly, read, paint, fish, dig, hug, sneeze, fall, hide, clap, drink, skate, cook, brush, slide, swing, wash'),
  tricky: list('birthday party, snowball fight, hot chocolate, pillow fight, treasure map, tooth fairy, sandcastle, loose tooth, lemonade stand, bedtime story, hide and seek, food fight, snow day, roller coaster, campfire, bubble bath, magic carpet, home run, haunted house, shooting star, trick or treat, piggyback ride, thunderstorm, messy room, movie night'),
};
const hard = {
  who: list('astronaut, plumber, dentist, magician, lifeguard, referee, ballerina, vampire, grandmother, bride, waiter, firefighter, scarecrow, cowboy, weatherman, flamingo, hedgehog, octopus, kangaroo, peacock, porcupine, sloth, lobster, airport, library, hospital, volcano, Hawaii, Egypt, Paris, Ohio, gas station, lighthouse, barn, stadium, jungle, desert island, North Pole, barbershop, bakery'),
  thing: list('microscope, telescope, parachute, wheelbarrow, toaster, lawn mower, chandelier, anchor, compass, thermometer, stapler, zipper, mousetrap, fire hydrant, hammock, trophy, passport, suitcase, trampoline, accordion, harmonica, pretzel, lasagna, avocado, wishbone, icicle, spiderweb, treadmill, dishwasher, escalator, billboard, tuxedo, earring, crutches, windmill, submarine, hot tub, lightbulb, magnet, mailbox'),
  action: list('juggle, whisper, sneak, yawn, shiver, tickle, argue, vote, faint, knit, hitchhike, propose, snore, stretch, borrow, wrestle, daydream, unlock, melt, sprinkle, vacuum, hibernate, eavesdrop, trip, rescue, balance, surrender, celebrate, translate, apologize, haunt, sweat, gossip, measure, burp'),
  tricky: list(`family reunion, traffic jam, brain freeze, bad hair day, stage fright, rush hour, spring cleaning, lost luggage, flat tire, burnt toast, leftovers, secret recipe, tug of war, musical chairs,
    three-legged race, hole in one, tailgate party, sunburn, message in a bottle, time machine, moon landing, northern lights, solar eclipse, cat nap, fairy godmother, ugly sweater, Easter egg hunt, first kiss,
    driving lesson, parking ticket, karaoke, photo booth, grocery list, laundry day, password, wrong number, long line, second wind, cold shoulder, gravity, jealousy, jet lag, deadline, retirement, déjà vu`),
};
export const DOODLES = { easy, hard };
// Deals every word once, in any order, before one comes round again.
export function dealer(words, random = Math.random) {
  let deck = [];
  return () => {
    if (!deck.length) deck = words.map((w) => [random(), w]).sort((a, b) => a[0] - b[0]).map(([, w]) => w);
    return deck.pop();
  };
}
