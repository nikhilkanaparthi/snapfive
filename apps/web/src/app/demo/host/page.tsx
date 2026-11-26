import type { Metadata } from 'next';
import { HostDashboard } from './host-dashboard';

export const metadata: Metadata = { title: 'Host dashboard preview', robots: { index: false } };

export default async function HostPage({
  searchParams,
}: {
  searchParams: Promise<{ via?: string }>;
}) {
  const { via } = await searchParams;
  return <HostDashboard via={via === 'studio' ? 'studio' : 'direct'} />;
}
