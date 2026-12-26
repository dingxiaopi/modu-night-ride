// Dev server for rendering: passes frames to server.mjs on the same origin, and never reloads mid-shot.
export default { server: { port: 5179, strictPort: true, hmr: false, proxy: { '/film-out': { target: `http://127.0.0.1:${process.env.FILM_PORT ?? 5199}`, rewrite: (p) => p.replace('/film-out', '') } } } };
