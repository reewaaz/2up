export interface MindPromptSeed {
  tag: string;
  prompt: string;
  options: [string, string, string, string];
}

/**
 * Mind Match prompts: four options each, preference-based so the fun is
 * predicting what your rival will pick (or fooling them with a lie).
 */
export const MIND_PROMPTS: MindPromptSeed[] = [
  { tag: 'FOOD', prompt: 'Pick the ultimate pizza topping.', options: ['Pepperoni', 'Pineapple', 'Mushrooms', 'Extra cheese'] },
  { tag: 'FOOD', prompt: 'Choose the best breakfast.', options: ['Pancakes', 'Bacon & eggs', 'Cereal', 'Cold pizza'] },
  { tag: 'FOOD', prompt: 'Best midnight snack?', options: ['Instant noodles', 'Ice cream', 'Toast', 'Cereal'] },
  { tag: 'FOOD', prompt: 'Pick your sauce allegiance.', options: ['Ketchup', 'Mayo', 'Hot sauce', 'No sauce, ever'] },
  { tag: 'FOOD', prompt: 'Which fry shape wins?', options: ['Classic fries', 'Curly fries', 'Waffle fries', 'Tater tots'] },
  { tag: 'FOOD', prompt: 'Pick a dessert to share (you won’t).', options: ['Chocolate cake', 'Cheesecake', 'Ice cream', 'Fruit'] },
  { tag: 'FOOD', prompt: 'Best way to eat an egg?', options: ['Fried', 'Scrambled', 'Boiled', 'Raw in a smoothie'] },
  { tag: 'FOOD', prompt: 'Choose your coffee order.', options: ['Black', 'Latte', 'Iced caramel thing', 'Tea, obviously'] },
  { tag: 'FOOD', prompt: 'Pick a taco filling.', options: ['Beef', 'Chicken', 'Fish', 'Just cheese'] },
  { tag: 'FOOD', prompt: 'Which food is most overrated?', options: ['Pizza', 'Sushi', 'Avocado toast', 'Cereal'] },

  { tag: 'TRAVEL', prompt: 'Pick a dream trip.', options: ['Beach paradise', 'Mountain cabin', 'Tokyo neon', 'Euro rail adventure'] },
  { tag: 'TRAVEL', prompt: 'Best airport activity?', options: ['Snack run', 'People watching', 'Duty-free browsing', 'Sprinting to the gate'] },
  { tag: 'TRAVEL', prompt: 'Choose a trip vibe.', options: ['Plan every minute', 'Total chaos', 'Lazy resort', 'Road trip snacks'] },
  { tag: 'TRAVEL', prompt: 'Which seat do you call dibs on?', options: ['Window', 'Aisle', 'Middle (chaos)', 'Standing'] },
  { tag: 'TRAVEL', prompt: 'Pick a weird hotel perk.', options: ['Infinity pool', 'Free minibar', 'Petting zoo', 'Rooftop karaoke'] },

  { tag: 'VIBES', prompt: 'Pick your ideal superpower.', options: ['Flight', 'Invisibility', 'Time travel', 'Super strength'] },
  { tag: 'VIBES', prompt: 'Choose the best season.', options: ['Summer', 'Autumn', 'Winter', 'Spring'] },
  { tag: 'VIBES', prompt: 'Pick a party role.', options: ['DJ', 'Snack guardian', 'Dance floor menace', 'Leaves at 9'] },
  { tag: 'VIBES', prompt: 'Which alarm sound wins?', options: ['Classic beep', 'Nature sounds', 'Favourite song', 'Five more minutes'] },
  { tag: 'VIBES', prompt: 'Pick your weekend plan.', options: ['Hike', 'Game night', 'Movie marathon', 'Sleep until noon'] },
  { tag: 'VIBES', prompt: 'Which emoji is your personality?', options: ['😎', '🤡', '😴', '🥹'] },
  { tag: 'VIBES', prompt: 'Pick a colour umbrella.', options: ['Black', 'Clear', 'Bright yellow', 'Transparent bubble'] },
  { tag: 'VIBES', prompt: 'Best kind of chair?', options: ['Beanbag', 'Gaming chair', 'Swing', 'The floor'] },

  { tag: 'CHAOS', prompt: 'Pick a questionable life choice.', options: ['Karaoke ballad', 'Bungee jump', 'Tattoo your pet’s name', 'Text your ex'] },
  { tag: 'CHAOS', prompt: 'Pick your apocalypse survival role.', options: ['Leader', 'Medic', 'Snack hoarder', 'Comic relief'] },
  { tag: 'CHAOS', prompt: 'Which would you rather fight?', options: ['100 duck-sized horses', '1 horse-sized duck', 'A very angry goose', 'A swarm of bees'] },
  { tag: 'CHAOS', prompt: 'Pick a fake excuse.', options: ['Traffic', 'My alarm broke', 'A pigeon stole it', 'I forgot'] },
  { tag: 'CHAOS', prompt: 'Pick a bizarre talent.', options: ['Perfect parallel parking', 'Never burn toast', 'Talk to pigeons', 'Always win claw machines'] },

  { tag: 'TASTE', prompt: 'Pick a movie night genre.', options: ['Horror', 'Comedy', 'Action', 'Rom-com'] },
  { tag: 'TASTE', prompt: 'Choose a musical era.', options: ['80s', '90s', '2000s', 'Right now'] },
  { tag: 'TASTE', prompt: 'Pick a smartphone wallpaper.', options: ['Mountains', 'My pet', 'Solid black', 'Chaos meme'] },
  { tag: 'TASTE', prompt: 'Best robot servant?', options: ['Chef bot', 'Cleaning bot', 'Homework bot', 'Prank bot'] },
  { tag: 'TASTE', prompt: 'Choose your dream car.', options: ['Classic convertible', 'Monster truck', 'Noodle stand', 'Hoverboard'] },

  { tag: 'LIFE', prompt: 'Pick a house upgrade.', options: ['Secret door', 'Trampoline floor', 'Rooftop hot tub', 'Slide to the kitchen'] },
  { tag: 'LIFE', prompt: 'What’s the best chore?', options: ['Dishwasher Tetris', 'Vacuuming', 'Folding laundry', 'All of them, weirdo'] },
  { tag: 'LIFE', prompt: 'Pick a pet dragon.', options: ['Tiny pocket dragon', 'Giant guard dragon', 'Dragon that cooks', 'Dragon that tells jokes'] },
  { tag: 'LIFE', prompt: 'Best amusement park ride?', options: ['Roller coaster', 'Ferris wheel', 'Drop tower', 'The bench with snacks'] },
  { tag: 'LIFE', prompt: 'Pick a silly walk.', options: ['Tiptoe', 'Moonwalk', 'Sneaky shuffle', 'VIP strut'] },
  { tag: 'LIFE', prompt: 'Choose a cape colour.', options: ['Coral', 'Electric blue', 'Lime green', 'Invisible'] },
  { tag: 'FUN', prompt: 'Pick your entrance theme song.', options: ['Epic orchestral', '90s hip-hop', 'Heavy metal', 'Slide whistle'] },
];
