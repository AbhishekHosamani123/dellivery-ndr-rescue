/** What an open dashboard hears the moment it happens. Never put a customer's name or contact details in it: the whole team reads it. */

export interface News { title: string; detail?: string; /** The dashboard page to open. */ link: string; tone?: 'good' | 'warn' | 'bad' }
