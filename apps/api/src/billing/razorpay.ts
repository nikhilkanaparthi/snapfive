import { createHmac, timingSafeEqual } from 'node:crypto';

/** Constant-time HMAC-SHA256 check (hex). */
export function verifyHmac(payload: string | Buffer, signature: string, secret: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(payload).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

export const sign = (payload: string | Buffer, secret: string) =>
  createHmac('sha256', secret).update(payload).digest('hex');

export interface RazorpayPayment {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
}

/** Minimal Razorpay REST client (orders + payment lookup). */
export class RazorpayClient {
  constructor(
    private readonly keyId: string,
    private readonly keySecret: string,
    private readonly http: typeof fetch = fetch,
  ) {}

  private auth() {
    return `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64')}`;
  }

  async createOrder(amountPaise: number, receipt: string, notes: Record<string, string>) {
    const res = await this.http('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { Authorization: this.auth(), 'content-type': 'application/json' },
      body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt, notes }),
    });
    if (!res.ok) throw new Error(`Razorpay order failed (${res.status})`);
    return (await res.json()) as { id: string; amount: number; currency: string };
  }

  async getPayment(paymentId: string) {
    const res = await this.http(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
      {
        headers: { Authorization: this.auth() },
      },
    );
    if (!res.ok) throw new Error(`Razorpay payment lookup failed (${res.status})`);
    return (await res.json()) as RazorpayPayment;
  }
}
