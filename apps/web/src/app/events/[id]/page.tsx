import type { Metadata } from 'next';
import { EventView } from './event-view';

// Private galleries must never be indexed.
export const metadata: Metadata = { title: 'Event', robots: { index: false, follow: false } };

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EventView id={id} />;
}
