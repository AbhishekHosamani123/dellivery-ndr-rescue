/** Made-up reviews, written by the sample customers about what they ordered. The same orders always give the same reviews. */

import type { Kind, Product } from './catalogue.ts';
import type { ShopOrder } from './orders.ts';

type Review = [stars: number, text: string];
/** What happy and unhappy customers say about each kind. */
const WORDS: Record<Kind, { happy: Review[]; unhappy: Review[] }> = {
  shirt: {
    happy: [[5, 'Fits just as I expected, and the cloth feels soft.'], [5, 'Looks the same as in the photos. Got two compliments at work.'], [4, 'Good shirt for the price. It needs a quick iron after each wash.'], [5, 'Kapda accha hai aur fitting bhi sahi. Paisa vasool.'], [4, 'Nice shirt and neat packing. Delivery took one day longer.'], [5, 'Light and comfortable. I wore it the whole day at a family function.']],
    unhappy: [[2, 'The size runs small. I always wear L, and this one is tight at the shoulders.'], [3, 'Nice look, but order one size up. The sleeves are short.'], [3, 'The colour is a little darker than in the photo.'], [1, 'Threads came out at the hem, and a button fell off in the first week.']],
  },
  't-shirt': {
    happy: [[5, 'Very soft. I bought two more for my brothers.'], [4, 'Good for daily wear. The colour is still the same after five washes.'], [5, 'Simple and comfortable, just what I wanted.'], [5, 'Rang bilkul photo jaisa hai. Bahut accha.'], [4, 'Nice fit, not too long. Good for college.'], [5, 'Great price for this quality.']],
    unhappy: [[2, 'The cloth is thin. You need a vest under it.'], [3, 'It became smaller after the first wash. Take one size up.'], [2, 'The size chart would help. M was too tight for me.'], [3, 'Okay for home, but the fabric feels rough.']],
  },
  jeans: {
    happy: [[5, 'Sits well at the waist, and the length is right.'], [4, 'Strong denim and good stitching. A bit stiff on the first day.'], [5, 'Goes with every shirt I have.'], [5, 'Fitting ekdum sahi hai, bilkul showroom jaisi.'], [4, 'Good quality. The pockets are deep enough for my phone.'], [5, 'I have washed it many times and it looks new.']],
    unhappy: [[2, 'Tight at the thighs. My usual size did not fit.'], [3, 'The waist is one size smaller than other brands.'], [2, 'The colour came off on my white shoes.'], [3, 'The cloth is hard and not comfortable for long rides.']],
  },
  jacket: {
    happy: [[5, 'Warm enough for a Delhi evening, and it looks great.'], [5, 'Feels much more expensive than it is.'], [4, 'Good jacket. The zip was a little stiff at first.'], [5, 'My daughter wears it every day.'], [4, 'Looks good with jeans. The parcel came in two days.'], [5, 'Bike ke liye perfect hai.']],
    unhappy: [[2, 'Too tight over a sweater. Choose a bigger size.'], [3, 'The sleeves are short for my size.'], [2, 'The lining is thin, so it is not for real winter.'], [3, 'It had a strong smell for the first few days.']],
  },
  dress: {
    happy: [[5, 'Beautiful dress. It falls so nicely when I walk.'], [5, 'Wore it to a birthday party, and everyone asked where I got it.'], [4, 'Lovely print. I had it made a little shorter.'], [5, 'Bahut sundar hai, photo se bhi accha.'], [4, 'Comfortable for the whole evening. Wash it by hand.'], [5, 'The fit is perfect, and it did not need any change.']],
    unhappy: [[2, 'The size is small at the chest. I had to send it to a tailor.'], [3, 'Pretty, but the cloth is thin. Wear something under it.'], [3, 'Too long for me, and one size too large at the waist.'], [2, 'The colour looks different in daylight.']],
  },
  sneaker: {
    happy: [[5, 'Very light. I walk 5 km every morning in them.'], [5, 'Comfortable from the first day.'], [4, 'Good grip and a soft sole. They get dirty fast.'], [5, 'Size bilkul sahi aaya. Running ke liye best.'], [4, 'Look better than in the photos. The laces are a bit long.'], [5, 'My son plays in them every day, and they still look good.']],
    unhappy: [[2, 'They run small. My toes hurt, so take one size up.'], [3, 'Good looks, but the size is tight at the front.'], [2, 'The sole became hard after a month.'], [1, 'The stitching opened at the side in three weeks.']],
  },
  'formal-shoe': {
    happy: [[5, 'Look very smart with a suit.'], [4, 'Good shoes. They need a few days to become soft.'], [5, 'Wore them at my cousin’s wedding for ten hours without pain.'], [5, 'Office ke liye ekdum sahi.'], [4, 'Nice finish, and easy to clean.'], [5, 'Solid shoes. I get asked about them all the time.']],
    unhappy: [[2, 'They bite at the heel. I needed a plaster on the first day.'], [3, 'Stylish, but too hard for a full day of walking.'], [2, 'Tight for wide feet. Order one size up.'], [3, 'The colour is lighter than in the photo.']],
  },
  bag: {
    happy: [[5, 'Just the right size for my things. The zip runs smoothly.'], [5, 'Looks much more expensive than it was.'], [4, 'Nice bag. I wish it had one more pocket inside.'], [5, 'Gifted it to my sister, and she loves it.'], [4, 'Strong enough for daily office use.'], [5, 'Quality acchi hai, aur color bhi same hai.']],
    unhappy: [[2, 'The strap feels weak. It started to come off after two weeks.'], [3, 'Smaller than it looks in the photo.'], [2, 'The material scratches fast.'], [3, 'Heavy, even when it is empty.']],
  },
  watch: {
    happy: [[5, 'Elegant and light. I forget that I am wearing it.'], [5, 'A lovely gift. The box was nice too.'], [4, 'Keeps the time well. The strap was stiff in the first week.'], [5, 'Bahut classy lagta hai.'], [4, 'Simple and clean. The numbers could be easier to read.'], [5, 'Looks better on the wrist than in the photos.']],
    unhappy: [[2, 'The strap broke after a month.'], [3, 'Good watch, but the strap is too large for a thin wrist.'], [2, 'The glass got a scratch in the first week.'], [3, 'The colour of the strap is not the same as in the photo.']],
  },
};

const DAY = 86_400_000;
/** The same words always give the same number. */
const numberOf = (words: string) => [...words].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 1_000_003, 7);

export interface SampleReview { product: string; who: string; stars: number; text: string; at: number }

/** None to six reviews for each product. Some products please everyone, and with others up to half of the people complain. Each text waits until all others of its kind were used. */
export function sampleReviews(orders: ShopOrder[], products: Pick<Product, 'id' | 'kind'>[], now: number): SampleReview[] {
  const old = orders.filter(({ sample, status, at }) => sample && status === 'delivered' && at < now - 15 * DAY).reverse();
  const used: Record<string, number> = {};
  return products.flatMap(({ id, kind }) => {
    const seed = numberOf(id);
    const faults = seed % 4;
    const buyers = [...new Map(old.filter(({ lines }) => lines.some((line) => line.id === id)).map((order) => [order.customer!, order])).values()].slice(0, seed % 7);
    return buyers.map(({ customer, at }, index) => {
      const mood = index % 2 === 1 && index < faults * 2 ? 'unhappy' : 'happy';
      const list = WORDS[kind][mood];
      const turn = (used[kind + mood] = (used[kind + mood] ?? -1) + 1);
      const [stars, text] = list[turn % list.length];
      return { product: id, who: customer!, stars, text, at: at + (6 + ((seed + index) % 8)) * DAY };
    });
  });
}
