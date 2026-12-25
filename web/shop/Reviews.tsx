/** What shoppers wrote about a product, and the form for those who got it. */

import { useEffect, useState } from 'react';
import type { Product } from '../../src/catalogue';
import { Icon } from './media';
import { day, plural } from './names';
import { loadReviews, sendReview, type Reviews } from './store';

const FIRST = 4;

function Row({ stars }: { stars: number }) {
  return <span className="star-row" role="img" aria-label={`${stars} out of 5 stars`}>{[1, 2, 3, 4, 5].map((one) => <Icon key={one} name="star" className={one <= Math.round(stars) ? 'full' : ''} />)}</span>;
}

/** Stars as five buttons. The radio boxes make them work with the arrow keys too. */
function Choose({ stars, onChange }: { stars: number; onChange: (stars: number) => void }) {
  return (
    <fieldset className="star-choice">
      <legend>Your stars</legend>
      {[1, 2, 3, 4, 5].map((one) => (
        <label key={one}><input type="radio" name="stars" checked={stars === one} onChange={() => onChange(one)} aria-label={plural(one, 'star')} /><Icon name="star" className={one <= stars ? 'full' : ''} /></label>
      ))}
    </fieldset>
  );
}

export function ReviewList({ product }: { product: Product }) {
  const [data, setData] = useState<Reviews>();
  const [mine, setMine] = useState({ stars: 5, text: '' });
  const [all, setAll] = useState(false);
  const [problem, setProblem] = useState('');
  const load = () => loadReviews(product.id).then((found) => {
    setData(found);
    const old = found.list.find((one) => one.mine);
    if (old) setMine({ stars: old.stars, text: old.text });
  });
  useEffect(() => { load().catch(() => setProblem('The reviews could not be loaded. Please try again later.')); }, [product.id]);
  const send = async (stars: number) => {
    setProblem('');
    try {
      await sendReview(product.id, stars, mine.text);
      if (!stars) setMine({ stars: 5, text: '' });
      await load();
    } catch (error) {
      setProblem((error as Error).message);
    }
  };
  const list = data?.list ?? [];
  const written = list.some((one) => one.mine);
  return (
    <section className="reviews" id="reviews" tabIndex={-1} aria-label="Reviews">
      <h2>Reviews</h2>
      {!data && !problem && <p className="note">Loading the reviews…</p>}
      {data && !list.length && <div className="no-reviews"><Icon name="star" /><p><b>No reviews yet</b>{data.may ? 'You got this product, so you can write the first one.' : 'You can write one after this product was delivered to you.'}</p></div>}
      {data && list.length > 0 && (
        <div className="score">
          <p><b>{data.average.toFixed(1)}</b><Row stars={data.average} /><small>{plural(list.length, 'review')}</small></p>
          <ul>
            {[5, 4, 3, 2, 1].map((stars) => {
              const count = list.filter((one) => one.stars === stars).length;
              return <li key={stars} aria-label={`${plural(stars, 'star')}: ${plural(count, 'review')}`}><span>{stars} <Icon name="star" className="full" /></span><i><i style={{ width: `${(count / list.length) * 100}%` }} /></i><small>{count}</small></li>;
            })}
          </ul>
        </div>
      )}
      <div className="review-list">
        {list.slice(0, all ? undefined : FIRST).map((one) => (
          <article key={`${one.at} ${one.text}`}>
            <p className="review-top"><Row stars={one.stars} />{one.sample && <span className="tag">Sample review</span>}</p>
            {one.text && <p>{one.text}</p>}
            <small>{one.mine ? 'You' : 'A shopper'}, {day(one.at)} {one.mine && <button className="plain" onClick={() => send(0)}>Delete</button>}</small>
            {one.answer && <blockquote><b>Answer from the shop</b>{one.answer}</blockquote>}
          </article>
        ))}
        {list.length > FIRST && !all && <button className="outline" onClick={() => setAll(true)}>Show all {list.length} reviews</button>}
      </div>
      {data?.may && (
        <form className="review-form" onSubmit={(event) => { event.preventDefault(); send(mine.stars); }}>
          <h3>{written ? 'Change your review' : 'You got this product. How is it?'}</h3>
          <Choose stars={mine.stars} onChange={(stars) => setMine({ ...mine, stars })} />
          <label className="field">What should others know?<textarea rows={3} maxLength={300} value={mine.text} onChange={(event) => setMine({ ...mine, text: event.target.value })} /></label>
          <button className="solid">{written ? 'Save the change' : 'Send my review'}</button>
        </form>
      )}
      {problem && <p className="problem" role="alert">{problem}</p>}
    </section>
  );
}
