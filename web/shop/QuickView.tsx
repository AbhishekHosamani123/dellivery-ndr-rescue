/** A product in a window, to look at it or to choose a size without leaving the list. */

import { useEffect, useState } from 'react';
import { productById } from '../../src/catalogue';
import { onView } from './Added';
import { BuyBox } from './Buy';
import { Price, Stars, Stock } from './cards';
import type { Shown } from './find';
import { Photo } from './media';
import { Window } from './Window';

export function QuickView() {
  const [id, setId] = useState('');
  useEffect(() => onView(setId), []);
  useEffect(() => {
    const close = () => setId('');
    addEventListener('hashchange', close);
    return () => removeEventListener('hashchange', close);
  }, []);
  const product = productById(id) as Shown | undefined;
  if (!product) return null;
  return (
    <Window title={product.name} className="quick" onClose={() => setId('')}>
      <div className="quick-body" data-item>
        <div className="quick-photos">
          {Array.from({ length: Math.min(2, product.photos) }, (_, view) => <Photo key={view} product={product} view={view} eager alt={product.name} sizes="(max-width: 640px) 50vw, 360px" />)}
        </div>
        <div className="quick-facts">
          <Stars product={product} />
          <Price product={product} />
          <Stock product={product} />
          <p>{product.about}</p>
          <BuyBox product={product} onAdded={() => setId('')} more={<a className="plain" href={`#/p/${product.id}`}>All details</a>} />
        </div>
      </div>
    </Window>
  );
}
