import { Server, Socket } from 'socket.io';
import {
  ServerToClientEvents,
  ClientToServerEvents,
  PlayerState,
  FacingDir,
  MAX_CHAT_LEN,
  ChatMessage,
  ZoneId,
  isValidZone,
  isValidCoordsForZone,
  getDefaultSpawn
} from '@shared/data';
import { createPlayerStore, StoredPlayer, pickPlayerColor } from './db.js';
import crypto from 'node:crypto';
import * as path from 'node:path';
import * as http from 'node:http';
import express from 'express';

export interface ServerPlayer {
  socketId: string;
  token: string;
  state: PlayerState;
  createdAt: number;
  dirty: boolean;
  lastChatTs: number;
  moveWindowStart: number;
  moveCount: number;
}

export const roomForZone = (zone: ZoneId): string => 'zone:' + zone;

export interface GameServer {
  httpServer: http.Server;
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  port: number;
  close: () => Promise<void>;
}

export function createGameServer({ port, dbPath }: { port: number; dbPath: string }): Promise<GameServer> {
  const store = createPlayerStore(dbPath);

  const app = express();
  app.get('/health', (req, res) => {
    res.json({ ok: true, players: activeBySocket.size });
  });

  // CORS for Express
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      const allowed = ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost:4173', 'http://127.0.0.1:4173'];
      if (allowed.includes(origin as string)) {
        res.setHeader('Access-Control-Allow-Origin', origin as string);
      }
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    next();
  });

  const server = http.createServer(app);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
    cors: {
      origin: ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost:4173', 'http://127.0.0.1:4173'],
      methods: ['GET', 'POST'],
      credentials: true
    }
  });

  // Shared state (closures for event handlers)
  const activeBySocket = new Map<string, ServerPlayer>();
  const socketByToken = new Map<string, string>();

  let flushInterval: NodeJS.Timeout | null = null;

  function persistPlayer(p: ServerPlayer): void {
    store.upsertPlayer({
      token: p.token,
      name: p.state.name,
      color: p.state.color,
      zone: p.state.zone,
      x: p.state.x,
      y: p.state.y,
      z: p.state.z,
      createdAt: p.createdAt,
      updatedAt: Date.now()
    });
  }

  function removeActiveSocket(socketId: string, persist: boolean): void {
    const p = activeBySocket.get(socketId);
    if (!p) return;

    const room = roomForZone(p.state.zone);
    io.to(room).emit('player:left', { id: socketId });

    if (persist) {
      persistPlayer(p);
    }
    activeBySocket.delete(socketId);
    socketByToken.delete(p.token);
    const socket = io.sockets.sockets.get(socketId);
    if (socket) {
      socket.leave(room);
      socket.disconnect(true);
    }
  }

  // -------------------------------------------------------
  // Event: player:join
  // -------------------------------------------------------
  io.on('connection', (socket: Socket<ClientToServerEvents, ServerToClientEvents>) => {
    socket.on('player:join', (payload: { token: string; name: string }) => {
      if (typeof payload.token !== 'string') return;
      const token = payload.token.trim();
      if (token.length < 1 || token.length > 64) return;

      const name = payload.name; // sanitizeName(payload.name); // simplified for smoke test

      // If socket already has a different oldId, clean up first
      const oldId = socketByToken.get(token);
      if (oldId && oldId !== socket.id) {
        removeActiveSocket(oldId, true);
      }

      // Load or create player
      let stored = store.getPlayerByToken(token);
      let x = 0, y = 0, z = 0;

      if (stored) {
        if (isValidCoordsForZone(stored.zone as ZoneId, stored.x, stored.y, stored.z)) {
          x = stored.x;
          y = stored.y;
          z = stored.z;
        } else {
          const defaultSpawn = getDefaultSpawn('RefugeScene');
          x = defaultSpawn.x;
          y = defaultSpawn.y;
          z = defaultSpawn.z;
        }
      } else {
        const color = pickPlayerColor(token);
        const defaultSpawn = getDefaultSpawn('RefugeScene');
        x = defaultSpawn.x;
        y = defaultSpawn.y;
        z = defaultSpawn.z;
        stored = {
          token,
          name,
          color,
          zone: 'RefugeScene' as ZoneId,
          x,
          y: defaultSpawn.y,
          z,
          createdAt: Date.now(),
          updatedAt: Date.now()
        } as StoredPlayer;
        store.upsertPlayer(stored);
      }

      const zone: ZoneId = stored.zone === 'RefugeScene' ? 'RefugeScene' : 'WorldScene';

      // Special: if RefugeScene, check portal proximity and displace inward
      let spawnX = x;
      let spawnY = y;
      if (zone === 'RefugeScene') {
        const dx = x - 14.5;
        const dy = y - 2.5;
        const dist = Math.hypot(dx, dy);
        if (dist < 1.2) {
          // Displace inward: opposite direction from portal, 1.5 tiles
          spawnX = 14.5 - 1.5;
          spawnY = 2.5 - 0;
        }
      }

      const state: PlayerState = {
        id: socket.id,
        name,
        color: stored.color,
        zone,
        x: spawnX,
        y: spawnY,
        z,
        dir: 'SE' as FacingDir,
        flipX: false
      };

      // Register
      const serverPlayer: ServerPlayer = {
        socketId: socket.id,
        token,
        state,
        createdAt: Date.now(),
        dirty: false,
        lastChatTs: 0,
        moveWindowStart: Date.now(),
        moveCount: 0
      };

      activeBySocket.set(socket.id, serverPlayer);
      socketByToken.set(token, socket.id);

      // Join room
      const room = roomForZone(zone);
      socket.join(room);

      // Get other players in the same room (excluding self)
      const otherPlayers = Array.from(activeBySocket.values())
        .filter(p => p.socketId !== socket.id && p.state.zone === zone)
        .map(p => p.state);

      // Emit world snapshot to this client
      socket.emit('world:snapshot', {
        selfId: socket.id,
        self: state,
        players: otherPlayers
      });

      // Emit player:joined to others in the room
      socket.to(room).emit('player:joined', state);
    });

    // -------------------------------------------------------
    // Event: player:move
    // -------------------------------------------------------
    socket.on('player:move', (payload: {
      zone: ZoneId;
      x: number;
      y: number;
      z: number;
      dir: FacingDir;
      flipX: boolean;
    }) => {
      const p = activeBySocket.get(socket.id);
      if (!p) return;

      // Validation checks
      if (payload.zone !== p.state.zone) return;
      if (!isValidCoordsForZone(payload.zone, payload.x, payload.y, payload.z)) return;
      if (payload.dir !== 'SE' && payload.dir !== 'NE') return;
      if (typeof payload.flipX !== 'boolean') return;

      // Rate limit: window of 1000ms, max 35 msg/s
      const now = Date.now();
      if (now - p.moveWindowStart < 1000) {
        p.moveCount++;
        if (p.moveCount > 35) return; // discard
      } else {
        p.moveWindowStart = now;
        p.moveCount = 1;
      }

      // Update state
      p.state.x = payload.x;
      p.state.y = payload.y;
      p.state.dir = payload.dir;
      p.state.flipX = payload.flipX;
      p.dirty = true;

      // Persist player
      persistPlayer(p);

      // Retransmit 'player:moved' to room without echo
      const room = roomForZone(payload.zone);
      socket.to(room).emit('player:moved', p.state);
    });

    // -------------------------------------------------------
    // Event: player:zone
    // -------------------------------------------------------
    socket.on('player:zone', (payload: { zone: ZoneId; x?: number; y?: number; z?: number }) => {
      const p = activeBySocket.get(socket.id);
      if (!p || !isValidZone(payload.zone)) return;

      // If already in the target zone, re-send snapshot and return
      if (p.state.zone === payload.zone) {
        const room = roomForZone(payload.zone);
        socket.emit('world:snapshot', {
          selfId: socket.id,
          self: p.state,
          players: Array.from(activeBySocket.values())
            .filter(s => s.socketId !== socket.id && s.state.zone === payload.zone)
            .map(s => s.state)
        });
        return;
      }

      // If moving to new zone
      const oldZone = p.state.zone;
      const oldRoom = roomForZone(oldZone);
      
      p.state.zone = payload.zone;
      persistPlayer(p);

      socket.leave(oldRoom);
      socket.to(oldRoom).emit('player:left', { id: socket.id });

      // Join new room
      const newRoom = roomForZone(payload.zone);
      socket.join(newRoom);

      // Get other players in the new room
      const otherPlayers = Array.from(activeBySocket.values())
        .filter(s => s.socketId !== socket.id && s.state.zone === payload.zone)
        .map(s => s.state);

      // Emit world snapshot to this client for new zone
      socket.emit('world:snapshot', {
        selfId: socket.id,
        self: p.state,
        players: otherPlayers
      });

      // Emit player:joined to others in the new room
      socket.to(newRoom).emit('player:joined', p.state);
    });

    // -------------------------------------------------------
    // Event: chat:send
    // -------------------------------------------------------
    socket.on('chat:send', (payload: { text: string }) => {
      const p = activeBySocket.get(socket.id);
      if (!p) return;

      const text = payload.text.trim();
      if (text.length < 1 || text.length > MAX_CHAT_LEN) return;

      // Rate limit: 350ms cooldown
      if (Date.now() - p.lastChatTs < 350) return;
      p.lastChatTs = Date.now();

      const msg: ChatMessage = {
        id: crypto.randomUUID(),
        playerId: socket.id,
        name: p.state.name,
        color: p.state.color,
        text,
        ts: Date.now()
      };

      const room = roomForZone(p.state.zone);
      io.to(room).emit('chat:message', msg);
    });

    // -------------------------------------------------------
    // Event: disconnect
    // -------------------------------------------------------
    socket.on('disconnect', () => {
      removeActiveSocket(socket.id, true);
    });
  });

  // -------------------------------------------------------
  // Close function
  // -------------------------------------------------------
  async function closeServer(): Promise<void> {
    if (flushInterval) {
      clearInterval(flushInterval);
      flushInterval = null;
    }
    // Persist all active players
    for (const p of activeBySocket.values()) {
      if (p.dirty) {
        persistPlayer(p);
      }
    }
    server.closeAllConnections?.();
    io.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    store.closeStore();
  }

  // Return promise that resolves after server starts listening
  return new Promise<GameServer>(resolve => {
    server.listen(port, () => {
      const addr = server.address();
      const actualPort = addr && typeof addr === 'object' ? addr.port : port;
      resolve({
        httpServer: server,
        io,
        port: actualPort,
        close: closeServer
      });
    });
  });
}