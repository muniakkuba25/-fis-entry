'use client';
import { Suspense } from 'react';
import { VideoLibrary } from '@/components/video-library';
import { Spinner } from '@/components/ui';

export default function VideosPage() {
  return <Suspense fallback={<div className="flex justify-center py-20"><Spinner /></div>}><VideoLibrary /></Suspense>;
}
