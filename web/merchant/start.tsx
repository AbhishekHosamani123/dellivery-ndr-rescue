import { setProducts } from '../../src/catalogue';
import { createRoot } from 'react-dom/client';
import { setProducts } from '../../src/catalogue';
import { Dashboard } from './Dashboard';

const loaded = await fetch('/api/shop/products').then((answer) => (answer.ok ? answer.json() : [])).catch(() => []);
setProducts(loaded); // So that products the merchant added have their name on every page.
createRoot(document.getElementById('app')!).render(<Dashboard />);
