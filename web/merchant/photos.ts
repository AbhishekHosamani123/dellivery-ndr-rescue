/** Makes photos small in the browser before they are sent, and knows where they are served. */

import { PHOTO_SIZES } from '../../src/product-input';

/** Products whose photos changed since this page was opened. The browser keeps photos for a day, so they need a new address here. */
const changed = new Map<string, number>();
const address = (id: string, view: number, size: number) => `/photos/${id}${view > 1 ? `-${view}` : ''}-${size}.webp`;
export const photoOf = (id: string, view = 1, size: number = 400) => address(id, view, size) + (changed.has(id) ? `?${changed.get(id)}` : '');

/** Call this after the photos of a product changed. */
export async function renewPhotos(id: string, photos: number): Promise<void> {
  changed.set(id, Date.now());
  const all = Array.from({ length: photos }, (_, index) => PHOTO_SIZES.map((size) => address(id, index + 1, size))).flat();
  await Promise.all(all.map((url) => fetch(url, { cache: 'reload' })));
}

/** A photo in the form. A saved one has its place as `view`. x and y say in per cent which part stays when a new one is cut to a square. */
export interface Shot { key: string; url: string; view?: number; picture?: ImageBitmap; x: number; y: number }

export async function openPhoto(file: File): Promise<Shot> {
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) throw new Error(`We cannot open ${file.name}. Please choose a JPG, PNG or WebP picture.`);
  if (Math.min(picture.width, picture.height) < 400) throw new Error(`${file.name} is too small. Each side needs 400 pixels or more.`);
  return { key: crypto.randomUUID(), url: URL.createObjectURL(file), picture, x: 50, y: 50 };
}

const GOOD_BYTES = 150_000;
/** Cuts a square around the chosen middle and lowers the quality until the file is small. */
async function cut(picture: ImageBitmap, x: number, y: number, size: number): Promise<string> {
  const side = Math.min(picture.width, picture.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const paper = canvas.getContext('2d')!;
  paper.fillStyle = '#fff'; // Clear parts of a PNG become white.
  paper.fillRect(0, 0, size, size);
  paper.imageSmoothingQuality = 'high';
  paper.drawImage(picture, ((picture.width - side) * x) / 100, ((picture.height - side) * y) / 100, side, side, 0, 0, size, size);
  const save = (type: string, quality: number) => new Promise<Blob>((done) => canvas.toBlob((blob) => done(blob!), type, quality));
  const type = (await save('image/webp', 0.8)).type === 'image/webp' ? 'image/webp' : 'image/jpeg'; // Safari cannot write WebP.
  let file = await save(type, 0.84);
  for (let quality = 0.74; file.size > GOOD_BYTES && quality > 0.3; quality -= 0.1) file = await save(type, quality);
  return new Promise((done) => {
    const reader = new FileReader();
    reader.onload = () => done((reader.result as string).split(',')[1]);
    reader.readAsDataURL(file);
  });
}

/** What the server wants: the place of a photo to keep, or a new one in both sizes. */
export async function packPhoto({ view, picture, x, y }: Shot) {
  return view ?? { 800: await cut(picture!, x, y, 800), 400: await cut(picture!, x, y, 400) };
}
