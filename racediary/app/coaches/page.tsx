'use client';
import { Suspense } from 'react';
import { CoachesView } from '@/components/coaches-view';

export default function Page() {
  return <Suspense><CoachesView /></Suspense>;
}
