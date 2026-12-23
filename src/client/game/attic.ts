/** What is for sale on Attic, and what people give you. Where each thing stands is in gfx/things.ts. */
export interface Thing { id: string; name: string; /** In vouchers from the league; 0 for presents. */ price: number; words: string; by: string }
export const ATTIC: Thing[] = [
  { id: "cactus", name: "Cactus, answers to Grip", price: 20, words: "Needs nothing. Grows when nobody's looking, mostly on race nights.", by: "ilse.h, moving in with somebody who has a balloon" },
  { id: "duvet", name: "Duvet cover with dinosaurs", price: 25, words: "Washed. I'm forty-one now.", by: "marten_w" },
  { id: "fairy", name: "Fairy lights, four metres", price: 30, words: "One of them flickers. I never found out which.", by: "studio.third.floor" },
  { id: "lava", name: "Lava lamp", price: 40, words: "Works. Takes an hour to warm up. So do I.", by: "groovy.greta" },
  { id: "frame", name: "Picture frame, nearly new", price: 45, words: "Comes with a photo of strangers who look happy. Put your own in.", by: "thrift.corner" },
  { id: "rug", name: "Rug, black and white squares", price: 50, words: "Whenever I'd finished vacuuming I raised both arms. The family has asked me to stop.", by: "p.brackett" },
  { id: "bus", name: "Steering wheel, large", price: 60, words: "Off the 14. It has been to the sea four hundred times and always came back.", by: "lou.from.the.bus" },
  { id: "helmet", name: "Helmet stand", price: 65, words: "Helmet not included. You've got one.", by: "retired.at.last" },
  { id: "fish", name: "Goldfish, with bowl", price: 75, words: "He does laps. In three years he hasn't cut a single corner.", by: "quiet.house" },
  { id: "neon", name: "Neon sign, any number", price: 95, words: "Made to order. It hums a bit. You'll like the hum.", by: "signs.by.sol" },
  { id: "start", name: "Start lights from a kart track", price: 120, words: "Closed track, working lights. Buyer collects. Bring a ladder.", by: "Arno, Birch Lane" },
  { id: "seat", name: "Bucket seat from a rally car", price: 150, words: "The rest of the rally car is out of the question. It's still in a tree.", by: "co.driver.no.more" },
];
export const GIFTS: Thing[] = [
  { id: "glove", name: "Glove, left", price: 0, words: "Has your number on the inside. Smells of tea.", by: "Found by Arno" },
  { id: "drawing", name: "Drawing of you", price: 0, words: "Five wheels. He counted them.", by: "By Emil, nine" },
  { id: "jumper", name: "Jumper with sleeves", price: 0, words: "Your number, in wool. It was difficult.", by: "Knitted by Gran" },
  { id: "gerald", name: "Gerald", price: 0, words: "A pigeon. Don't ask.", by: "Won at the fair with Mika" },
];
export const thing = (id: string): Thing | undefined => [...ATTIC, ...GIFTS].find((x) => x.id === id);
