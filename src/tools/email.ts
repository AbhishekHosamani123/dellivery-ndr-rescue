/** Tools for the merchant's own email. No tool shows an address, and connecting one is only possible in the dashboard. */

import { MAILS_A_DAY } from '../mailbox.ts';
import { date, type Row, type Toolbox } from './kit.ts';

export function emailTools({ tool, send }: Toolbox): void {
  tool('look', 'get_email_status', 'Email status', 'Whether the shop can send email, and how many letters went out today, wait or failed, with the reason. Also how many people agreed to offers and confirmed their address.', {},
    async () => {
      const { box, trouble, today, waiting, next, failed, agreed, unconfirmed } = await send('/email');
      const { rows } = failed ? await send('/email/mails?list=failed') : { rows: [] };
      return {
        connected: !!box, problem: trouble, sent_today: today, most_a_day: MAILS_A_DAY, waiting, next_letter: next && date(next),
        failed_in_7_days: failed, last_failures: rows.map(({ kind, at, problem }: Row) => ({ kind, at: date(at), reason: problem })),
        agreed_to_offers: agreed, not_confirmed_yet: unconfirmed,
      };
    });

  tool('careful', 'send_test_email', 'Send a test email', "Sends one test letter to the merchant's own connected address, and says whether that worked. It cannot go to anyone else.", {}, () => send('/email/test', 'POST'));
}
