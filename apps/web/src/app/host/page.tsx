import type { Metadata } from 'next';
import { MyEvents } from './my-events';

export const metadata: Metadata = { title: 'My events', robots: { index: false } };

export default function HostPage() {
  return <MyEvents />;
}
