import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createApiApp } from './server/app.ts';
import { ensureDatabaseSchema, isTursoConfigured } from './server/db.ts';
import { startReadingReminderScheduler } from './server/reminders.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  await ensureDatabaseSchema();

  const app = createApiApp();

  // Frontend serving: serve built dist in production / npm start, Vite middleware in dev
  const distDir = path.resolve(__dirname, 'dist');
  const distIndexFile = path.join(distDir, 'index.html');
  const srcDir = path.resolve(__dirname, 'src');
  const shouldServeStaticDist =
    process.env.NODE_ENV === 'production' ||
    (process.env.npm_lifecycle_event === 'start' && fs.existsSync(distIndexFile)) ||
    (!fs.existsSync(srcDir) && fs.existsSync(distIndexFile));

  if (!shouldServeStaticDist) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (fs.existsSync(distIndexFile)) {
        res.sendFile(distIndexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `OpenPages server running on http://0.0.0.0:${PORT} (db=${
        isTursoConfigured() ? 'turso' : 'local'
      })`
    );
    startReadingReminderScheduler();
  });
}

startServer().catch((err) => {
  console.error('Failed to start OpenPages server:', err);
  process.exit(1);
});
