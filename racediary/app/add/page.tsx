'use client';
import { Suspense } from 'react';
import { AddFlow } from '@/components/add-flow';
import { Spinner } from '@/components/ui';

export default function AddPage() {
  return (
    <Suspense fallback={<div className="flex justify-center py-20"><Spinner /></div>}>
      <AddFlow />
    </Suspense>
  );
}
