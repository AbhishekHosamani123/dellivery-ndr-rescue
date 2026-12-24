/** Shows how to connect an AI app, and which apps are connected. */

import { useState } from 'react';
import { api, useLive } from './api';
import { Badge, Do, Loading, Tabs, when } from './ui';

interface Connection { id: string; name: string; host: string; canChange: boolean; at: number }

const ADDRESS = `${location.origin}/mcp`;
const COMMAND = `gemini mcp add --transport http shopi ${ADDRESS}`;

const APPS: Record<string, { name: string; steps: string[]; note: string; command?: string }> = {
  claude: {
    name: 'Claude',
    steps: ['Open claude.ai/customize/connectors.', 'Choose Add, then Add custom connector.', 'Paste the address above and choose Connect.'],
    note: 'The Free plan allows one custom connector.',
  },
  chatgpt: {
    name: 'ChatGPT',
    steps: ['Open ChatGPT in a web browser and go to Plugins.', 'Choose the plus button, then Add custom MCP server.', 'Enter a name, paste the address above and choose OAuth.'],
    note: 'This depends on your plan. OpenAI lists it for Business, Enterprise and Edu.',
  },
  gemini: {
    name: 'Gemini',
    steps: ['Open gemini.google.com and go to Customize, then Connectors.', 'Choose Custom and paste the address above.', 'Choose Connect.'],
    note: 'Google may not offer this in your country yet. Gemini CLI works everywhere it can be installed.',
  },
  cli: {
    name: 'Gemini CLI',
    steps: ['Run the command below in a terminal.', 'Start Gemini CLI and type /mcp auth shopi.'],
    note: 'Other apps that support MCP, such as Claude Code and Cursor, need only the address above.',
    command: COMMAND,
  },
};
const EXAMPLES = ['How were my sales this month?', 'Which orders should I pack today?', 'Set the stock of the White Linen Shirt to 25.', 'Which customers with a failed delivery need a person?'];

const Copy = ({ text }: { text: string }) => (
  <div className="copy"><code>{text}</code><Do className="small" action={() => navigator.clipboard.writeText(text)} done="Copied.">Copy</Do></div>
);

export function Connect() {
  const { data, error, reload } = useLive<Connection[]>('ops/connections');
  const [chosen, setChosen] = useState('claude');
  const app = APPS[chosen];
  return (
    <>
      <div className="page-title"><div><h1>Connect AI</h1><p>Run your shop from ChatGPT, Claude, Gemini or another AI app.</p></div></div>
      <div className="connect">
        <section className="panel">
          <h2>1. Copy this address</h2>
          <Copy text={ADDRESS} />
          <h2>2. Add it to your AI app</h2>
          <Tabs label="AI app" options={Object.entries(APPS).map(([id, { name }]) => [id, name])} chosen={chosen} onChoose={setChosen} />
          <ol>{app.steps.map((step) => <li key={step}>{step}</li>)}</ol>
          {app.command && <Copy text={app.command} />}
          <p className="muted">{app.note} Menu names can change.</p>
          <h2>3. Log in and choose what it may do</h2>
          <p>A page of this shop opens. Enter your dashboard password, and choose whether the app may only look or also make changes.</p>
          <h2>Then ask, for example</h2>
          <ul>{EXAMPLES.map((example) => <li key={example}>{example}</li>)}</ul>
        </section>
        <section className="panel">
          <h2>Connected apps</h2>
          {!data ? <Loading error={error} /> : !data.length ? <p className="empty">No app is connected yet.</p> : (
            <ul className="connections">
              {data.map(({ id, name, host, canChange, at }) => (
                <li key={id}>
                  <div><b>{name}</b><small>{host} · {when(at)}</small></div>
                  <Badge kind={canChange ? 'packed' : 'none'}>{canChange ? 'Can make changes' : 'Only looks'}</Badge>
                  <Do className="small" action={async () => { await api(`ops/connections/${encodeURIComponent(id)}`, 'DELETE'); await reload(); }} done="Disconnected.">Disconnect</Do>
                </li>
              ))}
            </ul>
          )}
          <p className="muted">A connected app can read sales, orders, products and customer chats. The company behind the app receives what it reads. Names, phone numbers and addresses that we recognise are hidden.</p>
        </section>
      </div>
    </>
  );
}
