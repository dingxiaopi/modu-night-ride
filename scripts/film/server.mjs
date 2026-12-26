// Receives frames from film.js: node scripts/film/server.mjs <output folder>
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

const out = process.argv[2] ?? 'film-out', FPS = 60, jobs = new Map();
mkdirSync(out, { recursive: true });
createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const u = new URL(req.url, 'http://x'), name = (u.searchParams.get('name') ?? '').replace(/[^\w-]/g, '');
  if (req.method !== 'POST' || !name) { res.end(); return; }
  const parts = [];
  req.on('data', (d) => parts.push(d));
  req.on('end', () => {
    const body = Buffer.concat(parts);
    if (u.pathname === '/still') { writeFileSync(join(out, `${name}.jpg`), body); res.end('ok'); return; }
    if (u.pathname === '/frame') {
      let p = jobs.get(name);
      if (!p) {
        p = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'fast', '-crf', '12',
          '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', join(out, `${name}.mp4`)], { stdio: ['pipe', 'inherit', 'inherit'] });
        jobs.set(name, p);
      }
      if (p.stdin.write(body)) res.end('ok'); else p.stdin.once('drain', () => res.end('ok'));
      return;
    }
    const p = jobs.get(name); // end
    if (!p) { res.end('none'); return; }
    jobs.delete(name); p.on('close', (c) => res.end(String(c))); p.stdin.end();
  });
}).listen(+(process.env.FILM_PORT ?? 5199), '127.0.0.1');
