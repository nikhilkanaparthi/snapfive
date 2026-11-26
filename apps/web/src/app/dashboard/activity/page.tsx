'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { ActivityView } from '@/components/workspace/activity-view';
import { useStudio } from '../shell';

export default function ActivityPage() {
  const { workspace } = useStudio();
  const router = useRouter();
  useEffect(() => {
    if (workspace.role !== 'owner') router.replace('/dashboard');
  }, [workspace.role, router]);
  return workspace.role === 'owner' ? <ActivityView workspaceId={workspace.id} /> : null;
}
