import { io, Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents, FacingDir } from '@shared/data';

export class Net {
  private static instance: Net;
  private socket: Socket<ServerToClientEvents, ClientToServerEvents>;
  private playerName: string;
  private playerToken: string;
  private selfId: string | null = null;

  private constructor() {
    this.playerToken = sessionStorage.getItem('playerToken') || crypto.randomUUID();
    sessionStorage.setItem('playerToken', this.playerToken);

    this.playerName = sessionStorage.getItem('playerName') || `Aventurero${Math.floor(Math.random() * 900) + 100}`;
    sessionStorage.setItem('playerName', this.playerName);

    this.socket = io({
      transports: ['websocket', 'polling'],
      autoConnect: false,
    });
  }

  static getInstance(): Net {
    if (!Net.instance) {
      Net.instance = new Net();
    }
    return Net.instance;
  }

  ensureConnected() {
    if (!this.socket.connected) {
      this.socket.connect();
      this.socket.once('connect', () => {
        this.socket.emit('player:join', { token: this.playerToken, name: this.playerName });
      });
    }
  }

  sendMove(zone: string, x: number, y: number, z: number, dir: FacingDir, flipX: boolean, force = false) {
    this.socket.emit('player:move', { zone, x, y, z, dir, flipX });
  }

  sendZone(zone: string, x?: number, y?: number, z?: number) {
    this.socket.emit('player:zone', { zone, x, y, z });
  }

  sendChat(text: string) {
    this.socket.emit('chat:send', { text });
  }

  getSelfId(): string | null {
    return this.selfId;
  }

  setSelfId(id: string) {
    this.selfId = id;
  }

  getName(): string { return this.playerName; }
  setName(name: string) { 
    this.playerName = name;
    sessionStorage.setItem('playerName', name);
  }

  onConnectionStatus(cb: (connected: boolean) => void): () => void {
    cb(this.socket.connected);
    const onConnect = () => cb(true);
    const onDisconnect = () => cb(false);
    this.socket.on('connect', onConnect);
    this.socket.on('disconnect', onDisconnect);
    return () => {
      this.socket.off('connect', onConnect);
      this.socket.off('disconnect', onDisconnect);
    };
  }

  on<K extends keyof ServerToClientEvents>(event: K, listener: ServerToClientEvents[K]): () => void {
    // Usamos any en la llamada interna para evitar problemas de tipo complejos
    // con socket.io-client, pero los tipos de entrada están validados
    const unsubscribe = (this.socket as any).on(event, listener);
    return () => (this.socket as any).off(event, listener);
  }
}