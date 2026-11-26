'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { TrashView } from '@/components/workspace/trash-view';
import { useStudio } from '../shell';

export default function TrashPage() {
  const { workspace } = useStudio();
  const router = useRouter();
  useEffect(() => {
    if (workspace.role !== 'owner') router.replace('/dashboard');
  }, [workspace.role, router]);
  return workspace.role === 'owner' ? <TrashView workspace={workspace} /> : null;
}
