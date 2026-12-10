import type { AddressInfo } from 'node:net';
import { existsSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { static as serveStatic, type Request, type Response, type NextFunction } from 'express';
import { Logger } from '@nestjs/common';
import { createApp } from './app';
import { loadConfig } from './config/env';

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const app = await createApp(config);
  const browserDir = resolve(process.cwd(), '../trivia-game/dist/trivia-game/browser');
  const indexFile = resolve(browserDir, 'index.html');
  if (existsSync(indexFile)) {
    const assets = serveStatic(browserDir, { index: false });
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (/^\/(?:api|health)(?:\/|$)/.test(req.path)) return next();
      return assets(req, res, () => {
        if ((req.method === 'GET' || req.method === 'HEAD') &&
            !extname(req.path) && req.accepts('html')) {
          res.setHeader('Cache-Control', 'no-cache');
          return res.sendFile(indexFile);
        }
        return next();
      });
    });
  }
  await app.listen(config.port);
  const { port } = app.getHttpServer().address() as AddressInfo;
  new Logger('Bootstrap').log(`listening on port ${port}`);
}

main().catch((error: unknown) => {
  console.error((error as Error).message);
  process.exitCode = 1;
});
