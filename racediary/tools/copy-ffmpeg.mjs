// Copies the in-browser video converter (ffmpeg.wasm, single-threaded build) into public/ffmpeg so the site serves it itself.
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'ffmpeg');
mkdirSync(out, { recursive: true });
const ff = join(root, 'node_modules', '@ffmpeg', 'ffmpeg', 'dist', 'esm');
const core = join(root, 'node_modules', '@ffmpeg', 'core', 'dist', 'esm');
// the whole ESM build is served as-is and imported at runtime (it is not bundled)
for (const f of ['index.js', 'classes.js', 'worker.js', 'const.js', 'errors.js', 'types.js', 'utils.js']) cpSync(join(ff, f), join(out, f));
for (const f of ['ffmpeg-core.js', 'ffmpeg-core.wasm']) {
  if (!existsSync(join(core, f))) { console.warn('ffmpeg core missing; video conversion will be unavailable'); break; }
  cpSync(join(core, f), join(out, f));
}
console.log('ffmpeg copied to public/ffmpeg');
