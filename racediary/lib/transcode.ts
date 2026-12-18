'use client';
import { db, now, save } from './db';
import { asset } from './util';
import type { Video } from './types';
import { probeVideo } from './video';

/**
 * Convert a stored video that this browser can't play (e.g. HEVC on Windows/Android) to MP4 (H.264) on the device,
 * with ffmpeg.wasm served by this site. Videos larger than 1080p are scaled down to 1080p. The original file is kept for download.
 */
interface FFmpegLike {
  on(ev: 'progress', cb: (e: { progress: number }) => void): void;
  load(cfg: { coreURL: string; wasmURL: string; classWorkerURL: string }): Promise<unknown>;
  writeFile(name: string, data: Uint8Array): Promise<unknown>;
  exec(args: string[]): Promise<number>;
  readFile(name: string): Promise<Uint8Array | string>;
  terminate(): void;
}

async function withFfmpeg<T>(onProgress: (p: number) => void, fn: (ff: FFmpegLike) => Promise<T>): Promise<T> {
  const abs = (p: string) => new URL(asset(p), location.href).href;
  // ffmpeg.wasm's own ES modules are served by this site and loaded at runtime (not bundled)
  const mod = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ abs('/ffmpeg/index.js'))) as { FFmpeg: new () => FFmpegLike };
  const ff = new mod.FFmpeg();
  ff.on('progress', ({ progress }) => onProgress(Math.max(0, Math.min(1, progress || 0))));
  await ff.load({ coreURL: abs('/ffmpeg/ffmpeg-core.js'), wasmURL: abs('/ffmpeg/ffmpeg-core.wasm'), classWorkerURL: abs('/ffmpeg/worker.js') });
  try { return await fn(ff); } finally { ff.terminate(); }
}

/** Run ffmpeg on a stored video and return the MP4 it makes. */
async function convert(v: Video, blob: Blob, args: string[], onProgress: (p: number) => void): Promise<Blob> {
  return withFfmpeg(onProgress, async (ff) => {
    const ext = (v.fileName.match(/\.[a-z0-9]+$/i)?.[0] || '.mov').toLowerCase();
    await ff.writeFile('in' + ext, new Uint8Array(await blob.arrayBuffer()));
    const code = await ff.exec(['-i', 'in' + ext, ...args, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', 'out.mp4']);
    if (code !== 0) throw new Error('ffmpeg exit code ' + code);
    const data = (await ff.readFile('out.mp4')) as Uint8Array;
    return new Blob([data.slice().buffer], { type: 'video/mp4' });
  });
}

/** Scale the long side down to `side` pixels (never up). */
const scaleTo = (side: number) => ['-vf', `scale='if(gte(iw,ih),min(iw,${side}),-2)':'if(gte(iw,ih),-2,min(ih,${side}))'`];

/** Keep the new file as the video and the first file as the original (for "download original"). */
async function keepConverted(v: Video, original: Blob, out: Blob, extra: Partial<Video>) {
  const probe = await probeVideo(out);
  if (!probe.playable) throw new Error('the converted file does not play');
  if (!(await db.blobs.get('orig:' + v.id))) await db.blobs.put({ id: 'orig:' + v.id, blob: original, kind: 'video', createdAt: now() });
  await db.blobs.put({ id: v.id, blob: out, kind: 'video', createdAt: now() });
  if (probe.thumb) await db.blobs.put({ id: 'thumb:' + v.id, blob: probe.thumb, kind: 'thumb', createdAt: now() });
  const fresh = (await db.videos.get(v.id)) || v;
  await save(db.videos, { ...fresh, codec: 'avc1', type: 'video/mp4', size: out.size, width: probe.width ?? v.width, height: probe.height ?? v.height, ...extra });
}

export async function transcodeStoredVideo(id: string, onProgress: (p: number) => void): Promise<void> {
  const v = await db.videos.get(id);
  const b = await db.blobs.get(id);
  if (!v || !b) throw new Error('video file not on this device');
  const big = Math.max(v.width || 0, v.height || 0) > 1920;
  const out = await convert(v, b.blob, [...(big ? scaleTo(1920) : []), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '128k'], onProgress);
  await keepConverted(v, b.blob, out, { converted: true });
}

export class ShrinkError extends Error {
  constructor(public code: 'too-long' | 'still-too-big' | 'no-length') { super(code); }
}

/**
 * Make a smaller MP4 copy that fits the cloud plan's largest file (e.g. 50 MB on the Supabase Free plan).
 * The bitrate comes from the video's length; the full-quality file stays on this device as 'orig:<id>'.
 */
export async function shrinkForCloud(id: string, maxMB: number, onProgress: (p: number) => void): Promise<number> {
  const v = await db.videos.get(id);
  const b = await db.blobs.get(id);
  if (!v || !b) throw new Error('video file not on this device');
  const dur = v.duration || (await probeVideo(b.blob)).duration;
  if (!dur) throw new ShrinkError('no-length');
  const limit = maxMB * 1024 * 1024;
  const audio = 96_000;
  for (const share of [0.82, 0.65]) {
    const video = Math.floor((limit * 8 * share) / dur - audio);
    if (video < 250_000) throw new ShrinkError('too-long');
    const side = video < 2_500_000 ? 1280 : 1920;
    const k = Math.floor(video / 1000);
    const out = await convert(v, b.blob, [...scaleTo(side), '-c:v', 'libx264', '-preset', 'veryfast', '-b:v', `${k}k`, '-maxrate', `${Math.floor(k * 1.25)}k`, '-bufsize', `${k * 2}k`, '-c:a', 'aac', '-b:a', '96k'], onProgress);
    if (out.size <= limit) { await keepConverted(v, b.blob, out, { converted: true, smallerCopy: true }); return out.size; }
  }
  throw new ShrinkError('still-too-big');
}
