/**
 * Reads recording date, GPS position, duration, size, rotation, frame rate and codec from MP4 / MOV (QuickTime) files
 * without loading the whole video: only the box headers and the 'moov' box are read.
 */
export interface VideoMeta {
  creation?: Date; // UTC moment
  creationLocal?: string; // YYYY-MM-DDTHH:MM:SS as recorded, when the file states its time zone
  tzOffsetMin?: number;
  dateSource?: 'quicktime' | 'mvhd';
  duration?: number;
  width?: number;
  height?: number;
  rotation?: number;
  fps?: number;
  codec?: string;
  gps?: { lat: number; lon: number; alt?: number };
  make?: string;
  model?: string;
  slowMotion?: boolean;
}

const MAC_EPOCH = Date.UTC(1904, 0, 1);
const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'udta', 'edts', 'dinf', 'meta', 'ilst']);
const td = new TextDecoder('utf-8');
const fourcc = (v: DataView, o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));

async function readAt(file: Blob, start: number, len: number) {
  return new DataView(await file.slice(start, start + len).arrayBuffer());
}

/** Find the top-level 'moov' box and return its bytes. */
async function findMoov(file: Blob): Promise<DataView | null> {
  let off = 0;
  const size = file.size;
  for (let guard = 0; off + 8 <= size && guard < 10000; guard++) {
    const h = await readAt(file, off, 16);
    let boxSize = h.getUint32(0);
    const type = fourcc(h, 4);
    let header = 8;
    if (boxSize === 1) { boxSize = Number(h.getBigUint64(8)); header = 16; }
    else if (boxSize === 0) boxSize = size - off;
    if (boxSize < header) return null;
    if (type === 'moov') {
      if (boxSize > 96 * 1024 * 1024) return null;
      return readAt(file, off, boxSize);
    }
    off += boxSize;
  }
  return null;
}

interface Track { handler?: string; timescale?: number; width?: number; height?: number; rotation?: number; codec?: string; samples?: number; sampleTime?: number; duration?: number }

function parseISO6709(s: string): VideoMeta['gps'] | undefined {
  const m = s.trim().match(/^([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)?/);
  if (!m) return undefined;
  const lat = Number(m[1]), lon = Number(m[2]);
  if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return undefined;
  return { lat, lon, alt: m[3] ? Number(m[3]) : undefined };
}

/** "2026-12-20T10:43:12+0100" → local string and offset. */
function parseAppleDate(s: string): { date: Date; local: string; tz?: number } | undefined {
  const m = s.trim().match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?/);
  if (!m) return undefined;
  const local = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
  let tz: number | undefined;
  if (m[7] === 'Z') tz = 0;
  else if (m[7]) { const sign = m[7][0] === '-' ? -1 : 1; const d = m[7].slice(1).replace(':', ''); tz = sign * (Number(d.slice(0, 2)) * 60 + Number(d.slice(2, 4))); }
  const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - (tz ?? 0) * 60000;
  return { date: new Date(tz == null ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : utc), local, tz };
}

export async function readVideoMeta(file: Blob): Promise<VideoMeta> {
  const meta: VideoMeta = {};
  const moov = await findMoov(file).catch(() => null);
  if (!moov) return meta;
  const tracks: Track[] = [];
  let cur: Track | null = null;
  let movieTimescale = 0, movieDuration = 0;
  const keys: string[] = [];
  const items: Record<string, string> = {};

  const walk = (start: number, end: number, parent: string) => {
    let o = start;
    while (o + 8 <= end) {
      let size = moov.getUint32(o);
      const type = fourcc(moov, o + 4);
      let hdr = 8;
      if (size === 1) { size = Number(moov.getBigUint64(o + 8)); hdr = 16; }
      else if (size === 0) size = end - o;
      if (size < hdr || o + size > end) break;
      const b = o + hdr, e = o + size;
      try {
        if (type === 'trak') { cur = {}; tracks.push(cur); walk(b, e, type); cur = null; }
        else if (type === 'meta') {
          // ISO 'meta' is a full box (4 bytes version/flags); QuickTime 'meta' is not.
          const isFull = fourcc(moov, b + 4) !== 'hdlr' && fourcc(moov, b + 8) === 'hdlr';
          walk(isFull ? b + 4 : b, e, 'meta');
        } else if (parent === 'ilst') {
          const idx = moov.getUint32(o + 4); // key index (1-based)
          let p = b;
          while (p + 16 <= e) {
            const ds = moov.getUint32(p);
            if (fourcc(moov, p + 4) === 'data' && ds >= 16) {
              const txt = td.decode(new Uint8Array(moov.buffer, moov.byteOffset + p + 16, ds - 16));
              const key = keys[idx - 1] || type;
              items[key] = txt;
            }
            if (ds < 8) break;
            p += ds;
          }
        } else if (CONTAINERS.has(type)) walk(b, e, type);
        else if (type === 'mvhd') {
          const v = moov.getUint8(b);
          const ct = v === 1 ? Number(moov.getBigUint64(b + 4)) : moov.getUint32(b + 4);
          movieTimescale = v === 1 ? moov.getUint32(b + 20) : moov.getUint32(b + 12);
          movieDuration = v === 1 ? Number(moov.getBigUint64(b + 24)) : moov.getUint32(b + 16);
          if (ct > 0) { const d = new Date(MAC_EPOCH + ct * 1000); if (d.getUTCFullYear() > 1990 && d.getUTCFullYear() < 2100) meta.creation = d; }
        } else if (type === 'tkhd' && cur) {
          const v = moov.getUint8(b);
          const m = b + (v === 1 ? 4 + 32 : 4 + 20) + 8 + 8; // skip times, ids, duration, reserved, layer/group/volume/reserved
          const a = moov.getInt32(m) / 65536, bb = moov.getInt32(m + 4) / 65536;
          const w = moov.getUint32(m + 36) / 65536, h = moov.getUint32(m + 40) / 65536;
          cur.width = Math.round(w); cur.height = Math.round(h);
          cur.rotation = ((Math.round((Math.atan2(bb, a) * 180) / Math.PI) % 360) + 360) % 360;
        } else if (type === 'mdhd' && cur) {
          const v = moov.getUint8(b);
          cur.timescale = v === 1 ? moov.getUint32(b + 20) : moov.getUint32(b + 12);
          cur.duration = v === 1 ? Number(moov.getBigUint64(b + 24)) : moov.getUint32(b + 16);
        } else if (type === 'hdlr') {
          const h = fourcc(moov, b + 8);
          if (cur && parent === 'mdia') cur.handler = h;
        } else if (type === 'stsd' && cur) {
          if (moov.getUint32(b + 4) > 0) cur.codec = fourcc(moov, b + 12);
        } else if (type === 'stts' && cur) {
          const n = moov.getUint32(b + 4);
          let samples = 0, t = 0;
          for (let i = 0; i < n && b + 8 + i * 8 + 8 <= e; i++) { const c = moov.getUint32(b + 8 + i * 8), d = moov.getUint32(b + 12 + i * 8); samples += c; t += c * d; }
          cur.samples = samples; cur.sampleTime = t;
        } else if (type === 'keys') {
          const n = moov.getUint32(b + 4);
          let p = b + 8;
          for (let i = 0; i < n && p + 8 <= e; i++) { const ks = moov.getUint32(p); keys.push(td.decode(new Uint8Array(moov.buffer, moov.byteOffset + p + 8, Math.max(0, ks - 8)))); p += ks; }
        } else if (type === '©xyz' || type === '\u00a9xyz') {
          const len = moov.getUint16(b);
          meta.gps ??= parseISO6709(td.decode(new Uint8Array(moov.buffer, moov.byteOffset + b + 4, Math.min(len, e - b - 4))));
        } else if (parent === 'udta' && (type === '©mak' || type === '©mod')) {
          const len = moov.getUint16(b);
          const s = td.decode(new Uint8Array(moov.buffer, moov.byteOffset + b + 4, Math.min(len, e - b - 4)));
          if (type === '©mak') meta.make ??= s; else meta.model ??= s;
        }
      } catch { /* a damaged box: skip it */ }
      o = e;
    }
  };
  walk(8, moov.byteLength, 'moov');

  const v = tracks.find((t) => t.handler === 'vide') || tracks.find((t) => t.width);
  if (v) {
    meta.width = v.width; meta.height = v.height; meta.rotation = v.rotation; meta.codec = v.codec;
    if (v.samples && v.sampleTime && v.timescale) meta.fps = Math.round((v.samples / (v.sampleTime / v.timescale)) * 100) / 100;
  }
  if (movieTimescale && movieDuration) meta.duration = movieDuration / movieTimescale;
  else if (v?.timescale && v.duration) meta.duration = v.duration / v.timescale;

  const cd = items['com.apple.quicktime.creationdate'];
  const pd = cd ? parseAppleDate(cd) : undefined;
  if (pd) { meta.creation = pd.date; meta.creationLocal = pd.local; meta.tzOffsetMin = pd.tz; meta.dateSource = 'quicktime'; }
  else if (meta.creation) meta.dateSource = 'mvhd';
  const loc = items['com.apple.quicktime.location.ISO6709'];
  if (loc) meta.gps = parseISO6709(loc) || meta.gps;
  meta.make = items['com.apple.quicktime.make'] || meta.make;
  meta.model = items['com.apple.quicktime.model'] || meta.model;
  if (meta.fps && meta.fps >= 100) meta.slowMotion = true;
  if (items['com.apple.quicktime.full-frame-rate-playback-intent'] === '0') meta.slowMotion = true;
  return meta;
}

export const codecName = (c?: string) => {
  if (!c) return '';
  if (c === 'avc1' || c === 'avc3') return 'H.264';
  if (c === 'hvc1' || c === 'hev1') return 'HEVC (H.265)';
  if (c === 'mp4v') return 'MPEG-4';
  if (c === 'av01') return 'AV1';
  if (c === 'vp09') return 'VP9';
  if (c.startsWith('ap')) return 'ProRes';
  return c;
};
