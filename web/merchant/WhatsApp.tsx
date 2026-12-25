/** Links the merchant's WhatsApp with a QR code, and shows what was sent. */

import { useEffect, useState } from 'react';
import type { Link, LinkState } from '../../src/link';
import { api, useLive } from './api';
import { useMe } from './me';
import { Badge, Do, Icon, Loading, PageTitle, when } from './ui';

type Data = Link & { subscribers: number; out: number; messages: { id: number; offer: boolean; text: string; status: string; seen: string | null; at: number }[] };

const STATE: Record<LinkState, [string, string]> = {
  off: ['Not set up', 'none'], sleeping: ['Gateway is not answering', 'failed'], refused: ['Wrong gateway key', 'failed'],
  disconnected: ['Not connected', 'none'], connecting: ['Waiting for your phone', 'needs_ops'], connected: ['Connected', 'delivered'],
};
const SENT: Record<string, string> = { queued: 'Waiting', sending: 'Sending', sent: 'Sent', failed: 'Failed', skipped: 'Not sent' };
const NEW_CODE_MS = 20_000;

export function WhatsApp() {
  const { data, error, reload } = useLive<Data>('ops/whatsapp');
  const [code, setCode] = useState<Link>();
  const isOwner = useMe().can('POST', '/whatsapp/connect');
  const link = async () => { setCode(await api<Link>('ops/whatsapp/connect', 'POST')); await reload(); };
  const waiting = !!code && data?.state !== 'connected';
  useEffect(() => { // A QR code works for a short time only.
    if (!waiting) return;
    const timer = setInterval(() => document.hidden || api<Link>('ops/whatsapp/connect', 'POST').then(setCode).catch(() => {}), NEW_CODE_MS);
    return () => clearInterval(timer);
  }, [waiting]);
  if (!data) return <Loading error={error} />;
  const [name, kind] = STATE[data.state];
  return (
    <>
      <PageTitle title="WhatsApp" about="Order news, offers, a shopping helper and the rescue chat, from your own number." />
      <div className="connect">
        <section className="panel">
          <header><h2>Your number</h2><Badge kind={kind}>{name}</Badge></header>
          {data.state === 'connected' ? (
            <>
              <p><b>+{data.phone}</b> is linked. Shoppers see this number on their order page.</p>
              {isOwner && <div className="buttons">
                <Do className="main" action={() => api('ops/whatsapp/test', 'POST')} done="Sent. Look at the chat with yourself in WhatsApp.">Send me a test</Do>
                <Do className="small" action={async () => { await api('ops/whatsapp/disconnect', 'POST'); setCode(undefined); await reload(); }} done="Disconnected.">Disconnect</Do>
              </div>}
            </>
          ) : data.state === 'off' ? (
            <><p>The shop needs a WhatsApp gateway (Evolution API). It keeps your WhatsApp linked, like WhatsApp Web does.</p><p>Start it with the steps in <a href="https://github.com/AbhishekHosamani123/dellivery-ndr-rescue/tree/main/whatsapp" target="_blank" rel="noopener">the WhatsApp guide</a>, then come back here to scan the code.</p></>
          ) : data.state === 'sleeping' || data.state === 'refused' ? (
            <><p>{data.state === 'refused' ? 'The gateway refused the key. Please check EVOLUTION_API_KEY.' : 'The gateway may be starting. This page checks again every few seconds.'}</p></>
          ) : (
            <>
              <ol><li>Open WhatsApp on your phone.</li><li>Go to Linked devices, then Link a device.</li><li>Scan the code.</li></ol>
              {code?.qr ? <img className="qr" src={code.qr} alt="QR code to link WhatsApp" width="260" height="260" /> : isOwner ? <Do className="main" action={link}>Show the QR code</Do> : <p>Only the owner can link the number.</p>}
              {code && !code.qr && <p className="muted">The code is on its way. Please try again in a few seconds.</p>}
              {code?.pairingCode && <p>Or type this code: <b>{code.pairingCode}</b></p>}
            </>
          )}
          <p className="muted">Use a spare number if you can. This way of linking is not an official WhatsApp product, and WhatsApp can block a number that sends too many offers.</p>
        </section>
        <section className="panel">
          <h2>Who gets messages</h2>
          <p><b>{data.subscribers}</b> {data.subscribers === 1 ? 'shopper has' : 'shoppers have'} asked for messages. {data.out > 0 && `${data.out} said STOP.`}</p>
          <ul>
            <li>Shoppers join by writing to you first, from their order page.</li>
            <li>We answer only them. Messages from anyone else, and from groups, are ignored and not saved here.</li>
            <li>STOP works at any time.</li>
            <li>Offers go out one by one, at most 100 a day.</li>
          </ul>
        </section>
      </div>
      <section className="panel sent"><header><h2>Last messages</h2></header>
        <ul className="rows">{data.messages.map((one) => <li key={one.id}><Icon name="chat" /><span>{one.text}<small>{one.offer ? 'Offer' : 'Order or chat'} · {when(one.at)}</small></span><Badge kind={one.status === 'failed' ? 'failed' : one.seen ? 'delivered' : 'none'}>{one.seen === 'read' ? 'Read' : one.seen === 'delivered' ? 'Delivered' : SENT[one.status]}</Badge></li>)}</ul>
        {!data.messages.length && <p className="empty">No messages yet.</p>}
      </section>
    </>
  );
}
