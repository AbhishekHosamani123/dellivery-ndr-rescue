/** Tools for the cash that the courier collects at the door and pays to the shop later. */

import { z } from 'zod';
import type { Row, Toolbox } from './kit.ts';

export function cashTools({ tool, send }: Toolbox): void {
  const day = z.iso.date().describe('Day of delivery, for example 2026-12-24');

  tool('look', 'get_cash', 'Cash from the courier', 'What the courier collected at the door for each day, what is paid, late or missing. With a day it lists the orders of that day, and "likely" names the ones the courier probably forgot.',
    { day: day.optional() },
    async (input) => {
      if (input.day) return send(`/cash/${input.day}`);
      const { wait, totals, days } = await send('/cash');
      return { usual_days_until_payment: wait, totals, days: days.slice(0, 30).map(({ sample, ...one }: Row) => one) };
    });

  tool('change', 'note_courier_payment', 'Write down a courier payment', 'Saves how much the courier paid for one day of deliveries, and says which orders are probably missing. It moves no money. Leave the amount out to take a wrong entry back.',
    { day, amount: z.number().int().min(0).optional().describe('In whole rupees, from the bank statement') },
    async (input) => {
      await send(`/cash/${input.day}`, input.amount === undefined ? 'DELETE' : 'POST', input.amount === undefined ? undefined : { amount: input.amount });
      return send(`/cash/${input.day}`);
    });
}
