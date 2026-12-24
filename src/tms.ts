/**
 * Client for the Dellivery TMS (transport management system).
 *
 * The TMS allows 30 requests a minute, fails at random, and sometimes loses the
 * response to a write that succeeded. Every write therefore carries an
 * Idempotency-Key made from a decision id. The caller saves the decision before
 * sending it, so any retry, even after a restart, reuses the same key.
 */

export type Slot = 'morning' | 'afternoon' | 'evening';

export interface NdrEvent {
  ndr_id: string;
  awb: string;
  brand: string;
  reason_code: string;
  courier_remark: string;
  attempt_no: number;
  attempted_at: string;
  payment_mode: string;
  cod_amount: number;
  customer: { name: string; phone: string; preferred_language: string | null };
  address: { line1: string; landmark?: string; city: string; pincode: string };
  items: { sku: string; name: string; qty: number }[];
}

export interface NdrPage {
  data: NdrEvent[];
  total: number;
  next_page: number | null;
}

export interface Shipment {
  awb: string;
  status: string;
  payment_link?: string | null;
  opted_out: boolean;
  timeline?: { at: string; event: string; detail: string }[];
}

/** One change to a shipment. `id` identifies the decision and never changes. */
export interface Write {
  id: string;
  action: 'reattempt' | 'address' | 'payment-mode' | 'rto' | 'opt-out';
  body: Record<string, string>;
}

/** The TMS refused the request, so sending it again will not help. */
export class TmsRefused extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(`TMS refused: ${status} ${code}`);
    this.status = status;
    this.code = code;
  }
}

/** Every retry failed. A write may or may not have reached the TMS. */
export class TmsUnavailable extends Error {}

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * Allows at most `limit` calls in any `windowMs`. Background work, such as
 * reading the NDR feed, gets only part of it, so customers never wait behind it.
 */
export class RateLimiter {
  private calls: number[] = [];
  private queues = { customer: Promise.resolve(), background: Promise.resolve() };
  private limits: { customer: number; background: number };
  private windowMs: number;
  private clock: { now: () => number; sleep: (ms: number) => Promise<void> };

  constructor(limit = 28, windowMs = 60_000, clock = { now: () => Date.now(), sleep }) {
    this.limits = { customer: limit, background: Math.floor(limit / 3) };
    this.windowMs = windowMs;
    this.clock = clock;
  }

  wait(kind: 'customer' | 'background' = 'customer'): Promise<void> {
    this.queues[kind] = this.queues[kind].then(async () => {
      for (;;) {
        const now = this.clock.now();
        this.calls = this.calls.filter((at) => now - at < this.windowMs);
        const over = this.calls.length - this.limits[kind];
        if (over < 0) {
          this.calls.push(now);
          return;
        }
        // Wait until enough old calls have left the window.
        await this.clock.sleep(this.windowMs - (now - this.calls[over]));
      }
    });
    return this.queues[kind];
  }
}

interface Options {
  limiter?: RateLimiter;
  background?: boolean;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  maxAttempts?: number;
}

export class TmsClient {
  private baseUrl: string;
  private apiKey: string;
  private limiter: RateLimiter;
  private background: boolean;
  private fetch: typeof fetch;
  private sleep: (ms: number) => Promise<void>;
  private maxAttempts: number;

  constructor(baseUrl: string, apiKey: string, options: Options = {}) {
    this.baseUrl = baseUrl;
    this.apiKey = apiKey;
    this.limiter = options.limiter ?? new RateLimiter();
    this.background = options.background ?? false;
    this.fetch = options.fetch ?? ((input, init) => fetch(input, init));
    this.sleep = options.sleep ?? sleep;
    this.maxAttempts = options.maxAttempts ?? 5;
  }

  openNdrs(page: number, perPage = 50): Promise<NdrPage> {
    return this.request('GET', `/v1/ndr?status=open&page=${page}&per_page=${perPage}`);
  }

  async ndrFor(awb: string): Promise<NdrEvent | null> {
    const page = await this.request<NdrPage>('GET', `/v1/ndr?awb=${encodeURIComponent(awb)}`);
    return page.data[0] ?? null;
  }

  shipment(awb: string): Promise<Shipment> {
    return this.request('GET', `/v1/shipments/${encodeURIComponent(awb)}`);
  }

  async isServiceable(pincode: string): Promise<boolean> {
    const result = await this.request<{ valid: boolean; serviceable: boolean }>('GET', `/v1/pincodes/${pincode}`);
    return result.valid && result.serviceable;
  }

  write(awb: string, write: Write): Promise<Shipment> {
    return this.request('POST', `/v1/shipments/${encodeURIComponent(awb)}/${write.action}`, write.body, write.id);
  }

  createTestNdr(body: { reason_code: string; language: string; customer_name: string }, id: string): Promise<NdrEvent> {
    return this.request('POST', '/v1/sandbox/ndr', body, id);
  }

  registerWebhook(url: string): Promise<unknown> {
    return this.request('POST', '/v1/webhooks', { url }, `webhook:${url}`);
  }

  private async request<T>(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
    const headers: Record<string, string> = { Authorization: `Bearer ${this.apiKey}` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

    let problem = '';
    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      await this.limiter.wait(this.background ? 'background' : 'customer');
      let delay = Math.min(500 * 2 ** (attempt - 1), 4000) * (0.5 + Math.random() / 2);
      try {
        const response = await this.fetch(this.baseUrl + path, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(8000),
        });
        if (response.ok) return (await response.json()) as T;
        problem = `status ${response.status}`;
        if (response.status === 429) {
          delay = Number(response.headers.get('Retry-After') ?? 2) * 1000 || 2000;
        } else if (response.status < 500) {
          throw new TmsRefused(response.status, await errorCode(response));
        }
      } catch (error) {
        if (error instanceof TmsRefused) throw error;
        problem ||= error instanceof Error ? error.name : 'network error';
      }
      if (attempt < this.maxAttempts) await this.sleep(delay);
    }
    throw new TmsUnavailable(`${method} ${path.split('?')[0]} failed ${this.maxAttempts} times: ${problem}`);
  }
}

async function errorCode(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: { code?: string } };
    return body.error?.code ?? 'UNKNOWN';
  } catch {
    return 'UNKNOWN';
  }
}
