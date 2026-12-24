/** Our own drawings for the shop, so it needs no product photos. */

import type { Kind } from '../../src/catalogue';

const SHAPES: Record<Kind, React.ReactNode> = {
  shirt: <><path d="M36 22 18 34l8 17 8-4v35h32V47l8 4 8-17-18-12-14 8z" /><path className="line" d="M36 22l14 14 14-14M50 36v46M50 48h0M50 60h0" /></>,
  't-shirt': <><path d="M36 24 17 36l9 16 8-4v34h32V48l8 4 9-16-19-12c-4 7-24 7-28 0z" /><path className="line" d="M36 24c4 9 24 9 28 0" /></>,
  jeans: <><path d="M32 16h36l5 70H56l-6-46-6 46H27z" /><path className="line" d="M31 25h38M50 25v15M35 25c0 8-3 10-5 10M65 25c0 8 3 10 5 10" /></>,
  jacket: <><path d="M36 18 20 28l-6 44 12 2 4-26v36h40V48l4 26 12-2-6-44-16-10-14 6z" /><path className="line" d="M50 24v60M36 18l6 14M64 18l-6 14M30 74h40M36 56h8M56 56h8" /></>,
  dress: <><path d="M38 14l-4 22 6 12-16 38h52L60 48l6-12-4-22-6 10H44z" /><path className="line" d="M40 48h20M44 54l-6 32M56 54l6 32" /></>,
  sneaker: <><path d="M12 40c8 4 16 2 22-8l28 20c8 4 24 4 26 16v6H12z" /><path className="sole" d="M10 72h80v7c0 2-2 3-4 3H14c-3 0-4-2-4-4z" /><path className="line" d="M42 40l-6 7M50 46l-6 7M58 51l-5 6" /></>,
  'formal-shoe': <><path d="M14 38c10 3 18 0 24-6l20 18c12 3 28 6 30 18v6H14z" /><path className="sole" d="M12 73h77v5H40l-2 6H14z" /><path className="line" d="M38 46l20 4M40 52l14 3M66 56c-2 6-2 12 0 17" /></>,
  bag: <><path d="M22 38h56l5 48H17z" /><path className="line" d="M36 48V30c0-18 28-18 28 0v18M34 64h32v14H34z" /></>,
  watch: <><path d="M38 8h24l3 22H35zM35 70h30l-3 22H38z" /><circle cx="50" cy="50" r="25" /><circle className="face" cx="50" cy="50" r="19" /><path className="line" d="M50 38v12l8 6" /></>,
};

export function Art({ kind, colour }: { kind: Kind; colour: string }) {
  return <svg className="art" viewBox="0 0 100 100" fill={colour} aria-hidden="true">{SHAPES[kind]}</svg>;
}

const ICONS = {
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 20c0-4 3-6 7-6s7 2 7 6z',
  heart: 'M12 20C5 15 3 11 3 8.500a4.500 4.500 0 0 1 9-1 4.500 4.500 0 0 1 9 1c0 2.500-2 6.500-9 11.500z',
  bag: 'M5 8h14l1 12H4zM8.500 8V7a3.500 3.500 0 0 1 7 0v1',
  search: 'M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM15.500 15.500 21 21',
  left: 'M14 6l-6 6 6 6',
  right: 'M10 6l6 6-6 6',
  close: 'M6 6l12 12M18 6 6 18',
  truck: 'M3 6h11v10H3zM14 10h4l3 3v3h-7zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  chat: 'M4 5h16v11H9l-5 4z',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  spark: 'M11 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 15l.8 2.200L22 18l-2.200.8L19 21l-.8-2.200L16 18l2.200-.8z',
};

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className={`icon icon-${name}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.700" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}
