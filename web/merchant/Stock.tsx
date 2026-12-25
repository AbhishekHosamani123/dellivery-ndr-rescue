/** The three stock pages. */

import { StockHistory } from './StockHistory';
import { StockOverview } from './StockOverview';
import { StockPlan } from './StockPlan';
import './stock.css';

export function Stock({ argument }: { argument: string }) {
  if (argument === 'plan') return <StockPlan />;
  return argument === 'history' ? <StockHistory /> : <StockOverview />;
}
