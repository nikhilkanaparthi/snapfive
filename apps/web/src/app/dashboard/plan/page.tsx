'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { PlanView } from '@/components/billing/plan-view';
import { useStudio } from '../shell';

export default function StudioPlanPage() {
  const { workspace } = useStudio();
  const router = useRouter();
  useEffect(() => {
    if (workspace.role !== 'owner') router.replace('/dashboard');
  }, [workspace.role, router]);
  return workspace.role === 'owner' ? <PlanView workspaceId={workspace.id} /> : null;
}
