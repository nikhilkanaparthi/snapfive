import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
// Copy lives in the shared next-intl messages (namespaces `studio` / `personal`).
import messages from '@snap5/shared/messages/en.json';

export type Channel = 'whatsapp' | 'sms' | 'email';
export interface NotifyJob {
  kind?: 'event-invite' | 'plan-reminder';
  channel: Channel;
  to: string;
  audience: 'studio' | 'personal';
  vars: {
    inviter?: string | null;
    studio: string;
    event?: string;
    app: string;
    link?: string;
    days?: string;
    date?: string;
    grace?: string;
  };
}

export interface NotifyConfig {
  production: boolean;
  msg91AuthKey?: string;
  msg91SmsTemplateId?: string;
  msg91WhatsappNumber?: string;
  msg91WhatsappTemplate?: string;
  sesFrom?: string;
  sesRegion?: string;
  outboxFile: string;
}

export function render(template: string, vars: Record<string, string | null | undefined>) {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');
}

export function compose(job: NotifyJob) {
  const ns = messages[job.audience] as {
    inviteMessage: string;
    inviteMessageAnon: string;
    inviteSubject: string;
  };
  const body = job.vars.inviter ? ns.inviteMessage : ns.inviteMessageAnon;
  return { text: render(body, job.vars), subject: render(ns.inviteSubject, job.vars) };
}

const digits = (phone: string) => phone.replace(/\D/g, '');

/**
 * Delivers invite messages. Providers are chosen by configuration; local dev
 * without credentials writes to an outbox file instead. Production never
 * falls back to the outbox, so a missing provider fails loudly.
 *
 * NOTE: MSG91 payload shapes follow their v5 Flow / WhatsApp bulk APIs and
 * need checking against the account's approved DLT/WhatsApp templates before
 * launch (template variables must match exactly).
 */
export async function deliver(job: NotifyJob, cfg: NotifyConfig, http: typeof fetch = fetch) {
  const { text, subject } = compose(job);

  if (job.channel === 'email') {
    if (cfg.sesFrom) {
      const ses = new SESv2Client({ region: cfg.sesRegion ?? 'ap-south-1' });
      await ses.send(
        new SendEmailCommand({
          FromEmailAddress: cfg.sesFrom,
          Destination: { ToAddresses: [job.to] },
          Content: { Simple: { Subject: { Data: subject }, Body: { Text: { Data: text } } } },
        }),
      );
      return 'ses';
    }
  } else if (cfg.msg91AuthKey) {
    if (job.channel === 'sms' && cfg.msg91SmsTemplateId) {
      const res = await http('https://control.msg91.com/api/v5/flow', {
        method: 'POST',
        headers: {
          authkey: cfg.msg91AuthKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          template_id: cfg.msg91SmsTemplateId,
          short_url: '0',
          recipients: [
            {
              mobiles: digits(job.to),
              inviter: job.vars.inviter,
              event: job.vars.event,
              link: job.vars.link,
            },
          ],
        }),
      });
      if (!res.ok) throw new Error(`MSG91 SMS failed: ${res.status}`);
      return 'msg91-sms';
    }
    if (job.channel === 'whatsapp' && cfg.msg91WhatsappNumber && cfg.msg91WhatsappTemplate) {
      const res = await http(
        'https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/',
        {
          method: 'POST',
          headers: {
            authkey: cfg.msg91AuthKey,
            'content-type': 'application/json',
            accept: 'application/json',
          },
          body: JSON.stringify({
            integrated_number: cfg.msg91WhatsappNumber,
            content_type: 'template',
            payload: {
              messaging_product: 'whatsapp',
              type: 'template',
              template: {
                name: cfg.msg91WhatsappTemplate,
                language: { code: 'en', policy: 'deterministic' },
                to_and_components: [
                  {
                    to: [digits(job.to)],
                    components: {
                      body_1: { type: 'text', value: job.vars.inviter ?? job.vars.studio },
                      body_2: { type: 'text', value: job.vars.event ?? '' },
                      body_3: { type: 'text', value: job.vars.link ?? '' },
                    },
                  },
                ],
              },
            },
          }),
        },
      );
      if (!res.ok) throw new Error(`MSG91 WhatsApp failed: ${res.status}`);
      return 'msg91-whatsapp';
    }
  }

  if (cfg.production) throw new Error(`No ${job.channel} provider configured`);
  await mkdir(path.dirname(cfg.outboxFile), { recursive: true });
  await appendFile(
    cfg.outboxFile,
    `[${new Date().toISOString()}] ${job.channel.toUpperCase()} → ${job.to}\n${job.channel === 'email' ? `Subject: ${subject}\n` : ''}${text}\n\n`,
  );
  return 'outbox';
}
