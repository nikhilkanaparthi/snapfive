import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { compose, deliver, type NotifyJob } from './notify';

const job = (over: Partial<NotifyJob> = {}): NotifyJob => ({
  channel: 'whatsapp',
  to: '+919800000001',
  audience: 'studio',
  vars: {
    inviter: 'Arjun',
    studio: 'Lumen Studio',
    event: 'Riya & Kabir',
    app: 'Snapbase',
    link: 'https://snapbase.in/join/event#token=abc',
  },
  ...over,
});
const outbox = () => path.join(mkdtempSync(path.join(tmpdir(), 'snap5-outbox-')), 'outbox.log');

describe('notify', () => {
  it('uses studio vs personal wording from the shared messages', () => {
    expect(compose(job()).text).toContain('Arjun from Lumen Studio invited you');
    expect(compose(job({ audience: 'personal' })).text).toMatch(/^Arjun invited you/);
    expect(compose(job()).text).toContain('https://snapbase.in/join/event#token=abc');
    const anon = { ...job().vars, inviter: null };
    expect(compose(job({ vars: anon })).text).toMatch(/^Lumen Studio invited you/);
    expect(compose(job({ audience: 'personal', vars: anon })).text).toMatch(/^You’ve been invited/);
  });

  it('local dev without providers writes to the outbox file', async () => {
    const f = outbox();
    expect(await deliver(job(), { production: false, outboxFile: f })).toBe('outbox');
    expect(readFileSync(f, 'utf8')).toContain('WHATSAPP → +919800000001');
  });

  it('production never silently falls back to the outbox', async () => {
    await expect(deliver(job(), { production: true, outboxFile: outbox() })).rejects.toThrow(
      /No whatsapp provider/,
    );
  });

  it('sends WhatsApp via MSG91 with the template variables', async () => {
    const http = vi.fn(async () => new Response('{}', { status: 200 }));
    const r = await deliver(
      job(),
      {
        production: true,
        outboxFile: outbox(),
        msg91AuthKey: 'k',
        msg91WhatsappNumber: '919999999999',
        msg91WhatsappTemplate: 'event_invite',
      },
      http as unknown as typeof fetch,
    );
    expect(r).toBe('msg91-whatsapp');
    const [url, init] = http.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('whatsapp-outbound-message');
    expect((init.headers as Record<string, string>).authkey).toBe('k');
    const body = JSON.parse(String(init.body));
    expect(body.payload.template.to_and_components[0].to).toEqual(['919800000001']);
  });

  it('surfaces provider failures so the job retries', async () => {
    const http = vi.fn(async () => new Response('nope', { status: 500 }));
    await expect(
      deliver(
        job({ channel: 'sms' }),
        { production: true, outboxFile: outbox(), msg91AuthKey: 'k', msg91SmsTemplateId: 't' },
        http as unknown as typeof fetch,
      ),
    ).rejects.toThrow(/MSG91 SMS failed/);
  });
});
