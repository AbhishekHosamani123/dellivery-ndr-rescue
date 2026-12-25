/** How the shop's WhatsApp is doing. Shared by the server and the dashboard. */

export type LinkState = 'off' | 'sleeping' | 'refused' | 'disconnected' | 'connecting' | 'connected';
export interface Link { state: LinkState; phone?: string; qr?: string; pairingCode?: string }
