'use client';
import { db, now, save } from './db';
import { asset } from './util';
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

export async function transcodeStoredVideo(id: string, onProgress: (p: number) => void): Promise<void> {
  const v = await db.videos.get(id);
  const b = await db.blobs.get(id);
  if (!v || !b) throw new Error('video file not on this device');
  const abs0 = (p: string) => new URL(asset(p), location.href).href;
  // ffmpeg.wasm's own ES modules are served by this site and loaded at runtime (not bundled)
  const mod = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ abs0('/ffmpeg/index.js'))) as { FFmpeg: new () => FFmpegLike };
  const ff = new mod.FFmpeg();
  ff.on('progress', ({ progress }) => onProgress(Math.max(0, Math.min(1, progress || 0))));
  const abs = (p: string) => new URL(asset(p), location.href).href;
  await ff.load({ coreURL: abs('/ffmpeg/ffmpeg-core.js'), wasmURL: abs('/ffmpeg/ffmpeg-core.wasm'), classWorkerURL: abs('/ffmpeg/worker.js') });
  try {
    const ext = (v.fileName.match(/\.[a-z0-9]+$/i)?.[0] || '.mov').toLowerCase();
    await ff.writeFile('in' + ext, new Uint8Array(await b.blob.arrayBuffer()));
    const big = Math.max(v.width || 0, v.height || 0) > 1920;
    const scale = big ? ['-vf', "scale='if(gte(iw,ih),1920,-2)':'if(gte(iw,ih),-2,1920)'"] : [];
    const code = await ff.exec(['-i', 'in' + ext, ...scale, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', 'out.mp4']);
    if (code !== 0) throw new Error('ffmpeg exit code ' + code);
    const data = (await ff.readFile('out.mp4')) as Uint8Array;
    const out = new Blob([data.slice().buffer], { type: 'video/mp4' });
    const probe = await probeVideo(out);
    if (!probe.playable) throw new Error('the converted file does not play either');
    if (!(await db.blobs.get('orig:' + id))) await db.blobs.put({ id: 'orig:' + id, blob: b.blob, kind: 'video', createdAt: now() });
    await db.blobs.put({ id, blob: out, kind: 'video', createdAt: now() });
    if (probe.thumb) await db.blobs.put({ id: 'thumb:' + id, blob: probe.thumb, kind: 'thumb', createdAt: now() });
    await save(db.videos, { ...v, codec: 'avc1', type: 'video/mp4', size: out.size, width: probe.width ?? v.width, height: probe.height ?? v.height, converted: true });
  } finally {
    ff.terminate();
  }
}
