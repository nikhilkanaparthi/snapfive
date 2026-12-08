import { APP_NAME, GRACE_DAYS, TRASH_RETENTION_DAYS, ARCHIVE_DAYS } from '@snap5/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Logo } from '@/components/logo';

/**
 * DRAFT legal pages, written around India's DPDP Act 2023. They MUST be
 * reviewed by a lawyer before launch (company name, grievance officer,
 * jurisdiction, children's data and refund terms are placeholders).
 */
const PAGES: Record<string, { title: string; sections: [string, string[]][] }> = {
  privacy: {
    title: 'Privacy policy',
    sections: [
      [
        'Who we are',
        [
          `${APP_NAME} lets photographers, studios and families share event photos privately with people they invite. For photos a studio uploads for its clients, the studio decides what is shared and with whom; we process those photos on its behalf.`,
        ],
      ],
      [
        'What we collect',
        [
          'Account: your mobile number and/or Google email, and your name if you give it.',
          'Content: photos, videos, music and album names you or your studio upload.',
          'Sharing: who was invited to which event, by phone or email, and their access settings.',
          'Billing: plan, amount and GSTIN for invoices. Card/UPI details are handled by Razorpay; we never see them.',
          'Security logs: sign-ins, invites, deletes and access changes, kept to protect your account.',
        ],
      ],
      [
        'How we protect it',
        [
          'Photos are stored privately and only ever shown through links that expire within minutes, after we check you are allowed to see them.',
          'Location (GPS) and camera data are removed from every shared copy of a photo and video.',
          'Every studio and family is kept separate at the database level.',
        ],
      ],
      [
        'Who we share it with',
        [
          `Only the service providers we need to run ${APP_NAME}: Google Firebase (sign-in), Cloudflare (storage), Amazon Web Services (email), MSG91 (WhatsApp/SMS), Razorpay (payments). We do not sell your data or use your photos for advertising or AI training.`,
        ],
      ],
      [
        'How long we keep it',
        [
          `When a plan ends, galleries become read-only for ${GRACE_DAYS} days, are then archived for ${ARCHIVE_DAYS} days, and are then permanently deleted.`,
          `Deleted photos stay in the owner’s trash for ${TRASH_RETENTION_DAYS} days, then are permanently deleted. Database backups roll over within 35 days.`,
          'Invoices are kept as long as Indian tax law requires.',
        ],
      ],
      [
        'Your rights (DPDP Act)',
        [
          'You can ask us to access, correct or erase your personal data, withdraw consent, or nominate someone to act for you. Event owners can remove anyone’s access at any time. Contact our Grievance Officer: [NAME], [EMAIL] — we respond within 30 days.',
        ],
      ],
      [
        'Children',
        [
          'School and family events may include children. Studios and schools uploading such photos must have the consent of a parent or guardian, and should share them only with that child’s family. [Legal review required: verifiable parental consent under DPDP s.9.]',
        ],
      ],
    ],
  },
  terms: {
    title: 'Terms of use',
    sections: [
      [
        `Using ${APP_NAME}`,
        [
          'You must have the right to upload and share everything you upload, including photos of other people and any music. Don’t upload anything illegal or that you don’t have permission to share.',
        ],
      ],
      [
        'Your content',
        [
          'You (or your studio) own your photos. You give us permission only to store, process and show them to the people you invite.',
        ],
      ],
      [
        'Plans',
        [
          'Plans are prepaid storage for a fixed period. When a plan ends your galleries become read-only, then are archived and later deleted, as described in our privacy policy. We remind you before this happens.',
        ],
      ],
      [
        'Invites',
        [
          'Invite links work once, only for the phone or email they were sent to, and expire. Don’t forward them.',
        ],
      ],
      [
        'Liability & law',
        [
          '[Placeholder — limitation of liability, governing law (India), courts of [CITY]. Legal review required.]',
        ],
      ],
    ],
  },
  refunds: {
    title: 'Refunds & cancellations',
    sections: [
      [
        'Refunds',
        [
          '[Placeholder — e.g. full refund within 7 days if no photos were uploaded; otherwise no refund for the remaining period. Business decision + legal review required.]',
        ],
      ],
      [
        'Cancellations',
        ['Plans don’t auto-renew. When a plan ends you can renew it, or let it lapse.'],
      ],
    ],
  },
};

export function generateStaticParams() {
  return Object.keys(PAGES).map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return { title: PAGES[slug]?.title ?? 'Legal' };
}

export default async function LegalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = PAGES[slug];
  if (!page) notFound();
  return (
    <div className="min-h-screen bg-ivory">
      <header className="container flex h-16 items-center justify-between">
        <Logo />
        <nav className="flex gap-4 text-sm text-ink/60">
          {Object.entries(PAGES).map(([k, p]) => (
            <Link
              key={k}
              href={`/legal/${k}`}
              className={k === slug ? 'text-ink' : 'hover:text-ink'}
            >
              {p.title}
            </Link>
          ))}
        </nav>
      </header>
      <main className="container max-w-3xl py-12">
        <p className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Draft — not yet reviewed by a lawyer. Bracketed text is a placeholder.
        </p>
        <h1 className="mt-8 font-display text-5xl font-medium tracking-tight">{page.title}</h1>
        {page.sections.map(([h, ps]) => (
          <section key={h} className="mt-10">
            <h2 className="font-display text-2xl">{h}</h2>
            {ps.map((p) => (
              <p key={p} className="mt-3 leading-relaxed text-ink/75">
                {p}
              </p>
            ))}
          </section>
        ))}
      </main>
    </div>
  );
}
