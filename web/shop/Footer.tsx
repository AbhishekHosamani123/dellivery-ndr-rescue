import { GROUPS, KINDS, NAV, REPO } from './names';

export function Footer() {
  return (
    <footer className="shop-footer">
      <div className="directory">
        <h2>Everything in the shop</h2>
        {GROUPS.map((group) => (
          <p key={group}><b>{group}:</b> {KINDS.filter((one) => one.group === group).map(({ kind, label }) => <a key={kind} href={`#/c/${kind}`}>{label}</a>)}</p>
        ))}
      </div>
      <div className="footer-columns">
        <div><h2>Shop</h2>{NAV.slice(1).map(([label, path]) => <a key={path} href={`#/c/${path}`}>{label}</a>)}</div>
        <div><h2>Your shopping</h2><a href="#/account">Your details</a><a href="#/orders">Orders</a><a href="#/saved">Saved products</a><a href="#/cart">Cart</a></div>
        <div><h2>Help</h2><a href="#/delivery">Delivery and returns</a><a href="#/privacy">Privacy</a><a href="#/contact">Contact</a><a href="#/about">About this shop</a></div>
        <div><h2>For the merchant</h2><a href="/console">Merchant dashboard</a><a href="#/demo">Watch the demo</a><a href={REPO}>Source code</a></div>
      </div>
      <p>Demo shop for India AI Open 2026. Nothing here is for sale, and deliveries use a test system. Photos: <a href="https://www.shopify.com/stock-photos">Burst by Shopify</a>.</p>
    </footer>
  );
}
