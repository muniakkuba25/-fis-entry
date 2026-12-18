'use client';
import { Suspense } from 'react';
import { Compare } from '@/components/compare';
import { Spinner } from '@/components/ui';

export default function ComparePage() {
  return <Suspense fallback={<div className="flex justify-center py-20"><Spinner /></div>}><Compare /></Suspense>;
}
