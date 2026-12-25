/** What the shop and its WhatsApp Worker (`whatsapp/`) say to each other. Plain data, also used by the dashboard. */

/** `off`: the WhatsApp Worker is not there. */
export type LinkState = 'off' | 'disconnected' | 'connecting' | 'expired' | 'connected' | 'reconnecting' | 'logged_out';

export interface Link {
  state: LinkState;
  /** The newest code, as the text inside the QR picture, and when WhatsApp made it. */
  qr?: string;
  madeAt?: number;
  /** When this try ends if nobody scans the code. */
  until?: number;
  /** The phone has scanned the code, and WhatsApp is finishing. */
  scanned?: boolean;
  phone?: string;
  name?: string;
  problem?: string;
}

/** `again`: it was surely not sent, so another try is safe. */
export type Sent = { id: string } | { problem: string; again: boolean };

export type Incoming =
  | { kind: 'message'; id: string; phone: string; name: string; text: string }
  | { kind: 'receipt'; id: string; seen: 'delivered' | 'read' }
  /** The linked number has changed. Without a number, `removed` says that the phone did it and not the shop. */
  | { kind: 'number'; phone: string; removed: boolean };

/** The methods of the one object in the WhatsApp Worker. */
export interface WhatsAppMethods {
  /** `watched`: somebody has the page open, so stay online. */
  status(watched?: boolean): Promise<Link>;
  link(site: string, key: string): Promise<Link>;
  unlink(): Promise<Link>;
  send(phone: string, text: string, picture?: string | null): Promise<Sent>;
}
