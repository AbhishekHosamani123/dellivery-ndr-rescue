/** Which component shows which page. New pages load when they are opened, so the first page is quick. */

import { lazy, useState, type ComponentType, type ReactNode } from 'react';
import { Activity } from './Activity';
import { AskAi } from './AskAi';
import { Board } from './Board';
import { Campaigns } from './Campaigns';
import { Customers } from './Customers';
import { Deliveries, Rules } from './Deliveries';
import { Ideas } from './Ideas';
import { Money } from './Money';
import { Orders } from './Orders';
import { Overview } from './Overview';
import { Products, Reviews } from './Products';
import { Reports } from './Reports';
import { Tasks } from './Tasks';
import { Team } from './Team';
import { WhatsApp } from './WhatsApp';

type View = ComponentType<{ argument: string }>;
const later: (() => Promise<unknown>)[] = [];
/** Fetches the pages that have not been opened yet, so that each one opens at once. */
export const loadAll = () => later.forEach((fetchPage) => fetchPage());

function load<Name extends string>(file: () => Promise<Record<Name, View>>, name: Name): View {
  let ready: View | undefined;
  const fetchPage = async () => ({ default: (ready = (await file())[name]) });
  const Waits = lazy(fetchPage);
  later.push(fetchPage);
  return function Page(props) {
    const [Shown] = useState<View>(() => ready ?? Waits);
    return <Shown {...props} />;
  };
}

const Briefing = load(() => import('./Briefing'), 'Briefing');
const Watchlist = load(() => import('./Watchlist'), 'Watchlist');
const Alerts = load(() => import('./Alerts'), 'Alerts');
const Cash = load(() => import('./Cash'), 'Cash');
const Cities = load(() => import('./Cities'), 'Cities');
const Stock = load(() => import('./Stock'), 'Stock');
const Returns = load(() => import('./Returns'), 'Returns');
const SalesDip = load(() => import('./SalesDip'), 'SalesDip');
const Email = load(() => import('./Email'), 'Email');
const Festivals = load(() => import('./Festivals'), 'Festivals');
const Automation = load(() => import('./Automation'), 'Automation');
const ProductHealth = load(() => import('./ProductHealth'), 'ProductHealth');
const Writer = load(() => import('./Writer'), 'Writer');
const Together = load(() => import('./Together'), 'Together');
const LiveShoppers = load(() => import('./LiveShoppers'), 'LiveShoppers');
const RepeatBuyers = load(() => import('./RepeatBuyers'), 'RepeatBuyers');
const Inbox = load(() => import('./Inbox'), 'Inbox');
const Funnel = load(() => import('./Funnel'), 'Funnel');
const BestTime = load(() => import('./BestTime'), 'BestTime');
const Searches = load(() => import('./Searches'), 'Searches');
const OwnerReport = load(() => import('./OwnerReport'), 'OwnerReport');
const Score = load(() => import('./Score'), 'Score');
const Memory = load(() => import('./Memory'), 'Memory');

/** `argument` is what follows the page's own path, for example an order number. */
export const VIEWS: Record<string, (argument: string) => ReactNode> = {
  '': () => <Overview />,
  briefing: (argument) => <Briefing argument={argument} />,
  tasks: (argument) => <Tasks argument={argument} />,
  watchlist: (argument) => <Watchlist argument={argument} />,
  alerts: (argument) => <Alerts argument={argument} />,
  activity: () => <Activity />,
  orders: (argument) => <Orders argument={argument} />,
  board: () => <Board />,
  deliveries: (argument) => <Deliveries awb={argument} />,
  rules: () => <Rules />,
  cities: (argument) => <Cities argument={argument} />,
  stock: () => <Stock argument="" />,
  'stock/plan': () => <Stock argument="plan" />,
  'stock/history': () => <Stock argument="history" />,
  money: () => <Money />,
  cash: () => <Cash argument="" />,
  returns: (argument) => <Returns argument={argument} />,
  campaigns: (argument) => <Campaigns tab="" argument={argument} />,
  'campaigns/approve': () => <Campaigns tab="approve" argument="" />,
  'campaigns/results': () => <Campaigns tab="results" argument="" />,
  'campaigns/coupons': () => <Campaigns tab="coupons" argument="" />,
  festivals: (argument) => <Festivals argument={argument} />,
  whatsapp: () => <WhatsApp />,
  email: (argument) => <Email argument={argument} />,
  automation: (argument) => <Automation argument={argument} />,
  'automation/log': () => <Automation argument="log" />,
  products: (argument) => <Products argument={argument} />,
  'products/health': (argument) => <ProductHealth argument={argument} />,
  'products/writer': (argument) => <Writer argument={argument} />,
  'products/together': (argument) => <Together argument={argument} />,
  ideas: () => <Ideas />,
  reviews: () => <Reviews />,
  customers: (argument) => <Customers argument={argument} />,
  'customers/live': (argument) => <LiveShoppers argument={argument} />,
  'customers/repeat': (argument) => <RepeatBuyers argument={argument} />,
  inbox: (argument) => <Inbox argument={argument} />,
  insights: (argument) => <Funnel argument={argument} />,
  'insights/time': (argument) => <BestTime argument={argument} />,
  'insights/searches': (argument) => <Searches argument={argument} />,
  reports: () => <Reports />,
  'reports/owner': (argument) => <OwnerReport argument={argument} />,
  'reports/score': (argument) => <Score argument={argument} />,
  dip: (argument) => <SalesDip argument={argument} />,
  ai: (argument) => <AskAi argument={argument} />,
  memory: (argument) => <Memory argument={argument} />,
  team: () => <Team />,
};
