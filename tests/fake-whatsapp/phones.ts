/**
 * Plays the phones in a test script, while a server runs with `-c wrangler.jsonc -c tests/fake-whatsapp/wrangler.jsonc`.
 * Start the script in the main folder:
 *
 *   const { phones, close } = await openPhones();
 *   await phones.scan();                              // after POST /api/ops/whatsapp/connect
 *   await phones.write('919800000001', 'Hello');      // a customer writes
 *   console.log(await phones.sent());                 // what the shop has sent
 *   await close();
 */

import { getPlatformProxy } from 'wrangler';
import type { WhatsApp } from './index.ts';

export async function openPhones() {
  const { env: { WHATSAPP }, dispose } = await getPlatformProxy<{ WHATSAPP: DurableObjectNamespace<WhatsApp> }>({ configPath: 'tests/fake-whatsapp/phones.jsonc', persist: false });
  return { phones: WHATSAPP.get(WHATSAPP.idFromName('shop')), close: dispose };
}
