'use client';
import { Suspense } from 'react';
import { Player } from '@/components/player';
import { Spinner } from '@/components/ui';

export default function PlayerPage() {
  return <Suspense fallback={<div className="flex justify-center py-20"><Spinner /></div>}><Player /></Suspense>;
}
