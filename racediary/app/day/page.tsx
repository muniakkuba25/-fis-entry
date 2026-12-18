'use client';
import { Suspense } from 'react';
import { DayView } from '@/components/day-view';
import { Spinner } from '@/components/ui';

export default function DayPage() {
  return <Suspense fallback={<div className="flex justify-center py-20"><Spinner /></div>}><DayView /></Suspense>;
}
