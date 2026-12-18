'use client';
import { Suspense } from 'react';
import { AssistantView } from '@/components/assistant-view';

export default function Page() {
  return <Suspense><AssistantView /></Suspense>;
}
