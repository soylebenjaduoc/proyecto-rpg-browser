import Phaser from 'phaser';
import {
  worldToIso,
  isoToWorld,
  TILE_W,
  TILE_H,
  depthKeyTile,
  HEIGHT_PX,
  buildTileMap,
  FurniDef,
  findPath,
  WORLD_TILE_GRID,
  WORLD_SURFACE_HEIGHTS,
  SPAWN_X,
  SPAWN_Y,
  BOSS_GATES,
  getWorldTile,
  depthKeyEntity,
  ZoneId
} from '@shared/data';
import { Player } from '../game/player';
import { Net } from '../net';
import { RemotePlayersManager } from '../game/remotePlayers';
import { initChatUI, addChatMessage, addSystemMessage, setConnectionStatus, isChatInputFocused } from '../ui/chat';
import { ChatBubbleManager } from '../game/chatBubble';
import type { PlayerState } from '@shared/data';

const WORLD_W = 1024;
const WORLD_H = 1024;
const CHUNK_SIZE = 16;

function shadeColor(color: number, factor: number): number {
  const r = Math.min(255, Math.round(((color >> 16) & 0xff) * factor));
  const g = Math.min(255, Math.round(((color >> 8) & 0xff) * factor));
  const b = Math.min(255, Math.round((color & 0xff) * factor));
  return (r << 16) | (g << 8) | b;
}

function tileDiamond(tx: number, ty: number, z = 0) {
  return [
    worldToIso(tx, ty, z),
    worldToIso(tx + 1, ty, z),
    worldToIso(tx + 1, ty + 1, z),
    worldToIso(tx, ty + 1, z)
  ];
}

export class WorldScene extends Phaser.Scene {
  public player!: Player;
  private tileMap: ReturnType<typeof buildTileMap> = [];
  private surfaceHeights: number[] = [0];
  private hoverGfx!: Phaser.GameObjects.Graphics;
  private pathGfx!: Phaser.GameObjects.Graphics;
  private hoveredTile: { tx: number; ty: number; z: number } | null = null;
  private minimapCtx: CanvasRenderingContext2D | null = null;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private loadedChunks = new Map<string, { floorGfx: Phaser.GameObjects.Graphics; objs: Phaser.GameObjects.GameObject[] }>();
  private totalChunks = (WORLD_W / CHUNK_SIZE) * (WORLD_H / CHUNK_SIZE);
  private minimapHandler: () => void = () => this.scene.start('RefugeScene');
  private pendingSpawn: Partial<PlayerState> | null = null;
  private net!: Net;
  private remotePlayers!: RemotePlayersManager;
  private chatUnsub: (() => void) | null = null;
  private unsubs: (() => void)[] = [];
  private chatContainer: HTMLDivElement | null = null;
  private chatBubbles!: ChatBubbleManager;
  private zoneOnConnect: ZoneId | null = null;
  private spawnOnConnect: { x: number; y: number; z: number } | null = null;

  constructor() {
    super('WorldScene');
  }

  init(self: PlayerState): void {
    // Guardar posición para create() en lugar de instanciar Player aquí
    if (self && typeof self.x === 'number' && typeof self.y === 'number') {
      this.pendingSpawn = { x: self.x, y: self.y, z: self.z, dir: self.dir, flipX: self.flipX };
    }
    // Reset transient state so create() will create it fresh
    this.pendingSpawn = this.pendingSpawn ?? {};
  }

  preload() {
    if (!this.textures.exists('playerPlaceholder')) {
      const g = this.add.graphics();
      g.fillStyle(0xffffff, 1);
      g.fillRect(0, 0, 48, 64);
      g.fillStyle(0x111827, 1);
      g.fillRect(28, 12, 16, 12);
      g.generateTexture('playerPlaceholder', 48, 64);
      g.destroy();
    }
  }

  create() {
    this.input.mouse?.disableContextMenu();

    // Inicializar Net singleton
    this.net = Net.getInstance();
    this.remotePlayers = new RemotePlayersManager(this, worldToIso);
    this.chatBubbles = new ChatBubbleManager(this);
    this.chatContainer = null;

    // UI de chat (idempotente al cambiar de escena); guardamos unsubscribe para limpiar en shutdown
    const chatInit = initChatUI(
      (text: string) => {
        // Respuesta instantánea 0 ms: muestra burbuja propia al enviar
        const s = this.player.sprite;
        this.chatBubbles.show('self', text, () => ({
          x: s.x,
          y: s.y - s.displayHeight * s.originY - 10
        }));
        this.net.sendChat(text);
      },
      this.net.getName(),
      (name) => this.net.setName(name)
    );
    this.unsubs.push(chatInit);

    this.net.ensureConnected();

    // Suscripciones a eventos del servidor
    this.unsubs.push(
      this.net.on('world:snapshot', (payload) => this.handleWorldSnapshot(payload))
    );
    this.unsubs.push(
      this.net.on('player:joined', (player) => this.remotePlayers.upsert(player))
    );
    this.unsubs.push(
      this.net.on('player:moved', (player) => this.remotePlayers.upsert(player))
    );
    this.unsubs.push(
      this.net.on('player:left', (payload) => {
        this.remotePlayers.remove(payload.id);
        this.chatBubbles.removeOwner(payload.id);
      })
    );
    this.unsubs.push(
      this.net.on('chat:message', (msg) => {
        addChatMessage(msg);
        if (msg.playerId !== this.net.getSelfId()) {
          this.chatBubbles.show(msg.playerId, msg.text, () => this.remotePlayers.getScreenAnchor(msg.playerId));
        }
      })
    );
    this.unsubs.push(
      this.net.onConnectionStatus((connected) => setConnectionStatus(connected))
    );

    // Hover y picking con mouse
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerdown', this.onPointerDown, this);

    // Tecla H para regresar al Refugio (Q/W/E/R libres para habilidades Fase 3)
    // Se captura tecla H solo si el input de chat no está focado; en shutdown se remueve
    this.minimapHandler = () => {
      if (isChatInputFocused()) return;
      this.net.sendZone('RefugeScene', 5.5, 5.5, 0);
      this.scene.start('RefugeScene');
    };
    this.input.keyboard?.on('keydown-H', this.minimapHandler);

    // Crear jugador: usar pendingSpawn si viene de init (cambio de escena),
    // o spawn por defecto. Aplica worldZ, facing, flipX desde pendingSpawn.
    const spawnX = this.pendingSpawn?.x ?? SPAWN_X + 0.5;
    const spawnY = this.pendingSpawn?.y ?? SPAWN_Y + 0.5;
    this.player = new Player(this, 'playerPlaceholder', spawnX, spawnY);
    if (this.pendingSpawn) {
      this.player.worldZ = this.pendingSpawn.z ?? 0;
      this.player.facing = { dir: this.pendingSpawn.dir ?? 'SE', flipX: this.pendingSpawn.flipX ?? false };
      this.player.sprite.setFlipX(this.pendingSpawn.flipX ?? false);
    } else {
      this.player.worldZ = 0;
    }
    // Limpiar pendingSpawn después de usarlo
    this.pendingSpawn = null;

    this.pathGfx = this.add.graphics().setDepth(100000);
    this.hoverGfx = this.add.graphics().setDepth(100001);

    // Minimapa canvas ligero
    const minimapCanvas = document.getElementById('minimap') as HTMLCanvasElement;
    if (minimapCanvas) {
      minimapCanvas.style.display = 'block';
    }
    const mctx = minimapCanvas?.getContext('2d');
    if (mctx) {
      mctx.fillStyle = '#111827';
      mctx.fillRect(0, 0, minimapCanvas.width, minimapCanvas.height);
    }
    this.minimapCtx = mctx;
    this.minimapCanvas = minimapCanvas;

    this.scale.on('resize', this.onResize, this);
    this.onResize();
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.input.keyboard?.off('keydown-H', this.minimapHandler);
      this.input.off('pointermove', this.onPointerMove);
      this.input.off('pointerdown', this.onPointerDown);
      const mm = document.getElementById('minimap');
      if (mm) mm.style.display = 'none';
      this.remotePlayers.destroy();
      this.chatBubbles.destroy();
      // Limpiar subs de chat
      chatInit?.();
      this.unsubs.forEach(unsub => unsub());
      this.unsubs.length = 0;
      if (this.chatContainer) {
        this.chatContainer.remove();
      }
    });
  }

  sendLocalPlayerMove() {
    if (!this.net) return;
    const { dir, flipX } = this.player.facing;
    this.net.sendMove('WorldScene', this.player.worldPos.x, this.player.worldPos.y, this.player.worldZ, dir, flipX);
  }

  handleWorldSnapshot(payload: { selfId: string; self: PlayerState; players: PlayerState[] }) {
    const { selfId, self, players } = payload;
    // Guardar selfId para identificar mensajes propios
    this.net.setSelfId(selfId);
    if (this.zoneOnConnect === null) {
      this.zoneOnConnect = self.zone;
      this.spawnOnConnect = { x: self.x, y: self.y, z: self.z };
    }
    if (self.zone !== 'WorldScene') {
      this.zoneOnConnect = self.zone;
      this.spawnOnConnect = { x: self.x, y: self.y, z: self.z };
      if (self.zone === 'RefugeScene') {
        this.scene.start('RefugeScene');
        return;
      }
    }
    this.applyLocalPlayerState(self);
    this.remotePlayers.syncSnapshot(players);
  }

  applyLocalPlayerState(self: PlayerState) {
    this.player.worldPos = { x: self.x, y: self.y };
    this.player.worldZ = self.z;
    this.player.facing = { dir: self.dir, flipX: self.flipX };
    const isoPos = worldToIso(self.x, self.y, self.z);
    this.player.sprite.setPosition(isoPos.x, isoPos.y);
    this.player.sprite.setFlipX(self.flipX);
    this.player.sprite.setDepth(depthKeyEntity(self.x, self.y, self.z));
    this.player.sprite.setTint(self.dir === 'SE' ? 0x22c55e : 0x3b82f6);
  }

  pickTileExact(pointer: Phaser.Input.Pointer): { tx: number; ty: number; z: number } | null {
    const worldPos = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    if (!worldPos) return null;

    for (const z of WORLD_SURFACE_HEIGHTS) {
      // Signo +: wy + z * HEIGHT_PX (más alto probando primero)
      const surface = isoToWorld(worldPos.x, worldPos.y + z * HEIGHT_PX);
      if (surface.x >= 0 && surface.x < WORLD_W && surface.y >= 0 && surface.y < WORLD_H) {
        const tx = Math.floor(surface.x);
        const ty = Math.floor(surface.y);
        const wt = getWorldTile(tx, ty);
        if (wt && Math.abs(wt.surfaceZ - z) < 0.01) {
          return { tx, ty, z };
        }
      }
    }
    return null;
  }

  update(time: number, dt: number) {
    // Si el input focado es el chat, no procesar atajos de movimiento/teclado
    if (isChatInputFocused()) {
      this.remotePlayers.update(dt);
      // Still update minimap and other non-movement things
      this.updateMinimap();
      return;
    }

    // Mundo y jugador - usar getWorldTile para superficieZ
    this.player.update(
      dt / 1000,
      (wx, wy) => getWorldTile(Math.floor(wx), Math.floor(wy)).surfaceZ ?? 0
    );

    // Cámara que sigue al jugador (proyección isométral)
    const isoPos = worldToIso(this.player.worldPos.x, this.player.worldPos.y, this.player.worldZ);
    this.cameras.main.centerOn(isoPos.x, isoPos.y);

    // Streaming de chunks 16x16 lazy
    this.updateChunks();

    // Enviar movimiento del jugador local (~60ms throttle)
    this.sendLocalPlayerMove();

    // Actualizar jugadores remotos
    this.remotePlayers.update(dt);

    // Actualizar burbujas de chat
    this.chatBubbles.update(dt);

    // Debug: FPS, zona, tier, posición, Z, path length, chunks, zoom, tecla H
    const debug = document.getElementById('debug');
    if (debug) {
      const hoverTxt = this.hoveredTile
        ? `${this.hoveredTile.tx},${this.hoveredTile.ty} z=${this.hoveredTile.z}`
        : '-';
      const tier = this.getPlayerTier();
      const fps = Math.round(this.game.loop.actualFps);
      debug.innerText =
        `FPS: ${fps}\n` +
        `Zone: World\n` +
        `Tier: ${tier}\n` +
        `World: ${this.player.worldPos.x.toFixed(1)}, ${this.player.worldPos.y.toFixed(1)}\n` +
        `Z: ${this.player.worldZ.toFixed(2)}\n` +
        `Dir: ${this.player.facing.dir}, flipX: ${this.player.facing.flipX}\n` +
        `Hover: ${hoverTxt}\n` +
        `Path: ${this.player.path.length} pasos\n` +
        `Chunks: ${this.loadedChunks.size} / ${this.totalChunks}\n` +
        `Zoom: ${this.cameras.main.zoom.toFixed(2)}\n` +
        `H = Refugio (tecla H)`;
    }
    this.updateMinimap();
  }

  updateChunks() {
    const playerCx = Math.floor(this.player.worldPos.x / CHUNK_SIZE);
    const playerCy = Math.floor(this.player.worldPos.y / CHUNK_SIZE);
    const radius = 8; // Rango local ~17x17 chunks candidatos

    const minCx = Math.max(0, playerCx - radius);
    const maxCx = Math.min((WORLD_W / CHUNK_SIZE) - 1, playerCx + radius);
    const minCy = Math.max(0, playerCy - radius);
    const maxCy = Math.min((WORLD_H / CHUNK_SIZE) - 1, playerCy + radius);

    const wv = this.cameras.main.worldView;
    const margin = 128; // Margen en px para precargar sin pop-in

    const activeKeys = new Set<string>();

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        // Calcular caja en pantalla a partir de sus 4 esquinas iso
        const p0 = worldToIso(cx * CHUNK_SIZE, cy * CHUNK_SIZE, 0);
        const p1 = worldToIso((cx + 1) * CHUNK_SIZE, cy * CHUNK_SIZE, 0);
        const p2 = worldToIso((cx + 1) * CHUNK_SIZE, (cy + 1) * CHUNK_SIZE, 0);
        const p3 = worldToIso(cx * CHUNK_SIZE, (cy + 1) * CHUNK_SIZE, 0);

        const minX = Math.min(p0.x, p1.x, p2.x, p3.x);
        const maxX = Math.max(p0.x, p1.x, p2.x, p3.x);
        const minY = Math.min(p0.y, p1.y, p2.y, p3.y);
        const maxY = Math.max(p0.y, p1.y, p2.y, p3.y);

        const intersects =
          maxX >= wv.x - margin &&
          minX <= wv.x + wv.width + margin &&
          maxY >= wv.y - margin &&
          minY <= wv.y + wv.height + margin;

        const key = `${cx},${cy}`;
        if (intersects) {
          activeKeys.add(key);
          if (!this.loadedChunks.has(key)) {
            this.createChunk(cx, cy);
          }
        }
      }
    }

    // Destruir chunks que ya no intersectan la cámara
    for (const [key, chunk] of this.loadedChunks.entries()) {
      if (!activeKeys.has(key)) {
        chunk.floorGfx.destroy();
        for (const obj of chunk.objs) {
          if (obj && obj.destroy) obj.destroy();
        }
        this.loadedChunks.delete(key);
      }
    }
  }

  createChunk(cx: number, cy: number) {
    const key = `${cx},${cy}`;
    const chunkTxMin = cx * CHUNK_SIZE;
    const chunkTxMax = chunkTxMin + CHUNK_SIZE;
    const chunkTyMin = cy * CHUNK_SIZE;
    const chunkTyMax = chunkTyMin + CHUNK_SIZE;

    // Graphics para el piso del chunk (depth -10000)
    const floorGfx = this.add.graphics().setDepth(-10000);

    // 1. Un solo rombo grande del tamaño del chunk con color base A (0x4d6b47)
    const chunkPoints = [
      worldToIso(chunkTxMin, chunkTyMin, 0),
      worldToIso(chunkTxMax, chunkTyMin, 0),
      worldToIso(chunkTxMax, chunkTyMax, 0),
      worldToIso(chunkTxMin, chunkTyMax, 0)
    ];
    floorGfx.fillStyle(0x4d6b47, 1);
    floorGfx.fillPoints(chunkPoints, true);

    // 2. Encima, solo los tiles alternos (tx + ty) % 2 === 1 con color base B (0x425c3d)
    floorGfx.fillStyle(0x425c3d, 1);
    for (let tx = chunkTxMin; tx < chunkTxMax; tx++) {
      for (let ty = chunkTyMin; ty < chunkTyMax; ty++) {
        if ((tx + ty) % 2 === 1) {
          const pts = tileDiamond(tx, ty, 0);
          floorGfx.fillPoints(pts, true);
        }
      }
    }

    this.loadedChunks.set(key, { floorGfx, objs: [] });
  }

  lookupWorldTile(tx: number, ty: number): { walkable: boolean; surfaceZ: number; color: number; kind: string } {
    const wt = getWorldTile(tx, ty);
    return { walkable: wt.walkable, surfaceZ: wt.surfaceZ, color: wt.color, kind: wt.kind };
  }

  updateMinimap() {
    if (!this.minimapCtx || !this.minimapCanvas) return;
    const mctx = this.minimapCtx;
    const mcw = this.minimapCanvas.width; // 136
    const mch = this.minimapCanvas.height; // 136
    // Limpiar canvas
    mctx.clearRect(0, 0, mcw, mch);

    // Fondo oscuro
    mctx.fillStyle = '#111827';
    mctx.fillRect(0, 0, mcw, mch);

    // Centro del minimap = spawn (world 512,512) -> canvas center (68,68)
    const centerX = mcw / 2;
    const centerY = mch / 2;

    // Punto de spawn (punto verde tenue en center)
    mctx.fillStyle = 'rgba(75,107,71,0.6)';
    mctx.beginPath();
    mctx.arc(centerX, centerY, 2, 0, Math.PI * 2);
    mctx.fill();

    // Punto del jugador (blanco, escalado a 136)
    const playerX = this.player.worldPos.x * (mcw / WORLD_W) + centerX;
    const playerY = this.player.worldPos.y * (mcw / WORLD_W) + centerY;
    mctx.fillStyle = '#ffffff';
    mctx.beginPath();
    mctx.arc(playerX, playerY, 2, 0, Math.PI * 2);
    mctx.fill();

    // 4 puntitos discretos para BOSS_GATES (esquinas lejanas, margin 48)
    for (const gate of BOSS_GATES) {
      const gx = gate.tx * (mcw / WORLD_W) + centerX;
      const gy = gate.ty * (mcw / WORLD_W) + centerY;
      mctx.fillStyle = '#6b6b6b';
      mctx.beginPath();
      mctx.arc(gx - 1.5, gy - 1.5, 1.5, 0, Math.PI * 2);
      mctx.fill();
    }
  }

  getTileTier(tx: number, ty: number): number {
    const d = Math.max(Math.abs(tx - SPAWN_X), Math.abs(ty - SPAWN_Y));
    if (d < 18) return 0;
    if (d < 55) return 1;
    if (d < 95) return 2;
    if (d < 125) return 3;
    return 4;
  }

  getPlayerTier(): number {
    return this.getTileTier(Math.floor(this.player.worldPos.x), Math.floor(this.player.worldPos.y));
  }

  onPointerMove = (pointer: Phaser.Input.Pointer) => {
    if (isChatInputFocused()) return;
    const hovered = this.pickTileExact(pointer);
    this.hoveredTile = hovered;
    const g = this.hoverGfx;
    g.clear();
    if (hovered) {
      // Dibujar rombo isométrico completo de 1 tile (64×32) con borde blanco/verde claro 2px
      const pts = tileDiamond(hovered.tx, hovered.ty, hovered.z);
      g.lineStyle(2, 0xa3e635, 1);
      g.strokePoints(pts, true);
      g.fillStyle(0xa3e635, 0.15);
      g.fillPoints(pts, true);
    }
  };

  onPointerDown = (pointer: Phaser.Input.Pointer) => {
    if (isChatInputFocused()) return;
    if (pointer.button !== 2) return;
    const picked = this.pickTileExact(pointer);
    if (!picked) return;

    // Evitar enviar el mismo tile o acumular pathGfx
    const targetX = picked.tx + 0.5;
    const targetY = picked.ty + 0.5;
    const existingPath = this.player.path;
    if (existingPath.length > 0 && existingPath[existingPath.length - 1].x === targetX && existingPath[existingPath.length - 1].y === targetY) {
      return; // Ya vamos a este tile
    }

    const path = findPath(WORLD_TILE_GRID, this.player.worldPos, { x: targetX, y: targetY });
    this.player.setPath(path);

    // Dibujar pathGfx: limpiar primero, luego línea y punto destino
    const pg = this.pathGfx;
    pg.clear();
    if (path.length > 0) {
      pg.lineStyle(2, 0x38bdf8, 0.8);
      const isoPoints = path.map(p => worldToIso(p.x, p.y, 0));
      pg.strokePoints(isoPoints);
      // Punto destino
      const destIso = worldToIso(targetX, targetY, 0);
      pg.fillStyle(0x38bdf8, 1);
      pg.fillCircle(destIso.x, destIso.y, 5);
    }
  };

  onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // Zoom compensado por resolución REF_W x REF_H para que Ctrl + - no revele más mapa
    // REF_W = 1920, REF_H = 1080 campo amplio sin revelar más mapa con Ctrl + -
    this.cameras.main.setZoom(Math.max(w / 1920, h / 1080));
  }
}