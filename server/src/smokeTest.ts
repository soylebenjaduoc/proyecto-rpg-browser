import { createGameServer } from './gameServer.js';
import { io as ioc, Socket } from 'socket.io-client';
import * as os from 'node:os';
import * as path from 'node:path';
import * as fs from 'node:fs';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'game-smoke-'));
const dbPath = path.join(tmpDir, 'game.db');
const timeout = setTimeout(() => { throw new Error('Timeout'); }, 10000);

try {
  const { io, port, close } = await createGameServer({ port: 0, dbPath });
  const url = `http://localhost:${port}`;

  const getSocket = (token: string) => ioc(url, { transports: ['websocket'], reconnection: false, forceNew: true, query: { token } });

  // 1) Alice and Bob join
  const alice = getSocket('alice');
  const bob = getSocket('bob');

  const aliceJoin = new Promise(resolve => alice.once('world:snapshot', resolve));
  const bobJoin = new Promise(resolve => bob.once('world:snapshot', resolve));
  const bobAppearsForAlice = new Promise(resolve => alice.once('player:joined', resolve));

  alice.emit('player:join', { token: 'alice', name: 'Alice' });
  bob.emit('player:join', { token: 'bob', name: 'Bob' });

  await Promise.all([aliceJoin, bobJoin, bobAppearsForAlice]);

  // 2) Alice moves
  const bobReceivesMove = new Promise(resolve => bob.once('player:moved', resolve));
  alice.emit('player:move', { zone: 'RefugeScene', x: 10, y: 10, z: 0, dir: 'SE', flipX: false });
  await bobReceivesMove;

  // 3) Chat
  const chatReceived = new Promise(resolve => {
    alice.once('chat:message', resolve);
    bob.once('chat:message', resolve);
  });
  alice.emit('chat:send', { text: 'hola mundo' });
  await chatReceived;

  // 4) Alice zones
  const aliceSnapshotWorld = new Promise(resolve => alice.once('world:snapshot', resolve));
  const bobSeesAliceLeave = new Promise(resolve => bob.once('player:left', resolve));
  alice.emit('player:zone', { zone: 'WorldScene' });
  await Promise.all([aliceSnapshotWorld, bobSeesAliceLeave]);

  // 5) Alice moves in World, reconnects
  alice.emit('player:move', { zone: 'WorldScene', x: 520.5, y: 515.5, z: 0, dir: 'SE', flipX: false });
  await new Promise(r => setTimeout(r, 200));
  alice.disconnect();
  const aliceRecon = getSocket('alice');
  const reconSnapshot = new Promise(resolve => aliceRecon.once('world:snapshot', resolve));
  aliceRecon.emit('player:join', { token: 'alice', name: 'Alice' });
  const snapshot: any = await reconSnapshot;
  if (snapshot.self.x !== 520.5 || snapshot.self.y !== 515.5) throw new Error('Persistence failed');

  // 6) Invalid move
  aliceRecon.emit('player:move', { zone: 'WorldScene', x: 99999, y: 0, z: 0, dir: 'SE', flipX: false });
  const healthRes = await fetch(`${url}/health`);
  if ((await healthRes.json()).ok !== true) throw new Error('Health check failed');

  // 7) Bob2 replaces Bob
  const bob2 = getSocket('bob');
  bob2.emit('player:join', { token: 'bob', name: 'Bob2' });
  await new Promise(r => setTimeout(r, 200));
  const healthRes2 = await fetch(`${url}/health`);
  if ((await healthRes2.json()).players !== 2) throw new Error('Duplicate players');

  console.log('OK: todos los checks multijugador y SQLite pasaron');
  await close();
  process.exit(0);
} catch (e) {
  console.error(e);
  process.exit(1);
} finally {
  clearTimeout(timeout);
  if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
}
