/** Figures and dates in words. */

export const rupees = (amount: number) => `${amount < 0 ? '−' : ''}₹${Math.abs(Math.round(amount)).toLocaleString('en-IN')}`;
export const shortRupees = (amount: number) =>
  amount >= 100_000 ? `₹${+(amount / 100_000).toFixed(1)}L` : amount >= 1000 ? `₹${+(amount / 1000).toFixed(1)}k` : `₹${amount}`;

export const when = (at: number | string) => new Date(at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** How long ago something happened, in words. */
export function ago(at: number): string {
  const minutes = Math.floor((Date.now() - at) / 60_000);
  return minutes < 1 ? 'Just now' : minutes < 60 ? `${minutes} min ago` : minutes < 1440 ? `${Math.floor(minutes / 60)} h ago` : when(at);
}

/** Sat 26 Dec. A day is a text like 2026-12-26. */
export const shortDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
