import { EVENT_TYPE_CONFIG, EVENT_TYPES, type EventType } from '@snap5/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { EventGallery } from '@/components/gallery/event-gallery';

export function generateStaticParams() {
  return EVENT_TYPES.map((type) => ({ type }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ type: string }>;
}): Promise<Metadata> {
  const { type } = await params;
  const cfg = EVENT_TYPE_CONFIG[type as EventType];
  // Galleries must never be indexed.
  return {
    title: cfg ? `${cfg.label} gallery demo` : 'Demo',
    robots: { index: false, follow: false },
  };
}

export default async function DemoPage({ params }: { params: Promise<{ type: string }> }) {
  const { type } = await params;
  if (!(EVENT_TYPES as readonly string[]).includes(type)) notFound();
  return <EventGallery type={type as EventType} />;
}
