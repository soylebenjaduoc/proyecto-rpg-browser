import { createGameServer } from './gameServer.js';
import * as path from 'node:path';
import * as fs from 'node:fs';

import { fileURLToPath } from 'node:url';
const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT ?? 4000);
const DB_PATH = process.env.DB_PATH
  ? process.env.DB_PATH
  : path.resolve(serverDir, 'data/game.db');

createGameServer({ port: PORT, dbPath: DB_PATH })
  .then(({ httpServer, io, port, close }) => {
    console.log(`Server running on port ${port}`);
    console.log(`DB path: ${DB_PATH}`);

    // SIGINT handler
    process.on('SIGINT', async () => {
      await close();
      process.exit(0);
    });

    // SIGTERM handler
    process.on('SIGTERM', async () => {
      await close();
      process.exit(0);
    });
  })
  .catch(err => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
