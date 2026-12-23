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
  ZoneId
} from '@shared/data';
import { Player } from '../game/player';
import { Net } from '../net';
import { RemotePlayersManager } from '../game/remotePlayers';
import { initChatUI, addChatMessage, addSystemMessage, setConnectionStatus, isChatInputFocused } from '../ui/chat';
import { ChatBubbleManager } from '../game/chatBubble';
import type { PlayerState } from '@shared/data';

const ROOM_W = 16;
const ROOM_H = 16;
const PORTAL_X = 14.5;
const PORTAL_Y = 2.5;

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

export class RefugeScene extends Phaser.Scene {
  public player!: Player;
  private tileMap: ReturnType<typeof buildTileMap> = [];
  private surfaceHeights: number[] = [0];
  private hoverGfx!: Phaser.GameObjects.Graphics;
  private pathGfx!: Phaser.GameObjects.Graphics;
  private hoveredTile: { tx: number; ty: number; z: number } | null = null;
  private net!: Net;
  private remotePlayers!: RemotePlayersManager;
  private chatUnsub: (() => void) | null = null;
  private unsubs: (() => void)[] = [];
  private chatContainer: HTMLDivElement | null = null;
  private chatBubbles!: ChatBubbleManager;
  private zoneOnConnect: ZoneId | null = null;
  private spawnOnConnect: { x: number; y: number; z: number } | null = null;
  private isTransitioning = false;

  constructor() {
    super('RefugeScene');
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
        const s = this.player.sprite;
        this.chatBubbles.show('self', text, () => ({
          x: s.x,
          y: s.y - s.displayHeight * s.originY - 10
        }));
        this.net.sendChat(text);
      },
      this.net.getName(),
      ((name: string) => this.net.setName(name))
    );
    this.unsubs.push(chatInit);

    // En conexión inicial, guardamos el zone y spawn para posible reconexión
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

    this.isTransitioning = false;

    // Piso damero 16x16
    const floorGfx = this.add.graphics().setDepth(-10000);
    for (let i = 0; i < ROOM_W; i++) {
      for (let j = 0; j < ROOM_H; j++) {
        const pts = tileDiamond(i, j, 0);
        floorGfx.fillStyle((i + j) % 2 === 0 ? 0x3b475e : 0x2f3a4f, 1);
        floorGfx.fillPoints(pts, true);
        floorGfx.lineStyle(1, 0x52627f, 0.8);
        floorGfx.strokePoints(pts, true);
      }
    }

    const furnis: FurniDef[] = [
      { id: 'rug01', x: 3, y: 3, w: 3, h: 2, baseZ: 0, height: 0, walkable: true, color: 0xf5f0e1, kind: 'rug' },
      { id: 'pillar01', x: 6, y: 3, w: 1, h: 1, baseZ: 0, height: 2.0, walkable: false, color: 0x6b7280, kind: 'pillar' },
      { id: 'pillar02', x: 11, y: 6, w: 1, h: 1, baseZ: 0, height: 2.0, walkable: false, color: 0x6b7280, kind: 'pillar' },
      { id: 'pillar03', x: 3, y: 9, w: 1, h: 1, baseZ: 0, height: 2.0, walkable: false, color: 0x6b7280, kind: 'pillar' },
      { id: 'block01', x: 9, y: 3, w: 2, h: 1, baseZ: 0, height: 0.8, walkable: false, color: 0xa3e635, kind: 'block' },
      { id: 'platform01', x: 5, y: 8, w: 1, h: 1, baseZ: 0, height: 0.5, walkable: true, color: 0xfbbf24, kind: 'platform' },
      { id: 'platform02', x: 6, y: 8, w: 1, h: 1, baseZ: 0, height: 0.5, walkable: true, color: 0xfbbf24, kind: 'platform' },
      { id: 'platformBase01', x: 4, y: 6, w: 2, h: 2, baseZ: 0, height: 1.0, walkable: true, color: 0xf59e0b, kind: 'platform' }
    ];

    this.tileMap = buildTileMap(ROOM_W, ROOM_H, furnis);

    // Lista exacta de alturas presentes (incluyendo decimales) de mayor a menor
    const heightSet = new Set<number>([0]);
    for (let x = 0; x < ROOM_W; x++) {
      for (let y = 0; y < ROOM_H; y++) {
        heightSet.add(this.tileMap[x][y].surfaceZ);
      }
    }
    this.surfaceHeights = Array.from(heightSet).sort((a, b) => b - a);

    // Objetos tile por tile
    for (const f of furnis) {
      for (let tx = f.x; tx < f.x + f.w; tx++) {
        for (let ty = f.y; ty < f.y + f.h; ty++) {
          if (f.kind === 'rug') {
            const g = this.add.graphics().setDepth(-5000);
            const pts = tileDiamond(tx, ty, 0);
            g.fillStyle(f.color, 1);
            g.fillPoints(pts, true);
            g.lineStyle(1, 0x9ca3af, 0.5);
            g.strokePoints(pts, true);
            continue;
          }

          const z0 = f.baseZ;
          const z1 = f.baseZ + f.height;
          const d = depthKeyTile(tx, ty, z1);
          const g = this.add.graphics().setDepth(d);

          const tN = worldToIso(tx, ty, z1);
          const tE = worldToIso(tx + 1, ty, z1);
          const tS = worldToIso(tx + 1, ty + 1, z1);
          const tW = worldToIso(tx, ty + 1, z1);
          const bE = worldToIso(tx + 1, ty, z0);
          const bS = worldToIso(tx + 1, ty + 1, z0);
          const bW = worldToIso(tx, ty + 1, z0);

          // Cara izquierda/SW
          g.fillStyle(shadeColor(f.color, 0.78), 1);
          g.fillPoints([tW, tS, bS, bW], true);
          g.lineStyle(1, 0x111827, 0.6);
          g.strokePoints([tW, tS, bS, bW], true);

          // Cara derecha/SE
          g.fillStyle(shadeColor(f.color, 0.56), 1);
          g.fillPoints([tS, tE, bE, bS], true);
          g.lineStyle(1, 0x111827, 0.6);
          g.strokePoints([tS, tE, bE, bS], true);

          // Cara superior
          g.fillStyle(f.color, 1);
          g.fillPoints([tN, tE, tS, tW], true);
          g.lineStyle(1, 0x111827, 0.6);
          g.strokePoints([tN, tE, tS, tW], true);

          const topCenter = worldToIso(tx + 0.5, ty + 0.5, z1);
          this.add
            .text(topCenter.x, topCenter.y, f.height.toFixed(1), {
              font: '11px Arial',
              color: f.kind === 'pillar' ? '#f9fafb' : '#111827'
            })
            .setOrigin(0.5, 0.5)
            .setDepth(d + 1);
        }
      }
    }

    // Portal hacia WorldScene centrado en (14.5, 2.5)
    const portalIso = worldToIso(PORTAL_X, PORTAL_Y, 0);
    const portalGfx = this.add.graphics().setDepth(-4000);
    portalGfx.fillStyle(0xa855f7, 1);
    portalGfx.fillEllipse(portalIso.x, portalIso.y, TILE_W * 0.9, TILE_H * 0.8);
    portalGfx.lineStyle(2, 0xe9d5ff, 1);
    portalGfx.strokeEllipse(portalIso.x, portalIso.y, TILE_W * 0.9, TILE_H * 0.8);
    this.add
      .text(portalIso.x, portalIso.y, 'PORTAL', {
        font: 'bold 9px Arial',
        color: '#ffffff'
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-3999);

    this.pathGfx = this.add.graphics().setDepth(100000);
    this.hoverGfx = this.add.graphics().setDepth(100001);

    this.player = new Player(this, 'playerPlaceholder', 5.5, 5.5);
    this.player.worldZ = 0;

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      this.hoveredTile = this.pickTileExact(p);
      this.hoverGfx.clear();
      if (this.hoveredTile) {
        const { tx, ty, z } = this.hoveredTile;
        const ok = this.tileMap[tx][ty].walkable;
        this.hoverGfx.lineStyle(2.5, ok ? 0x22c55e : 0xef4444, 1);
        this.hoverGfx.strokePoints(tileDiamond(tx, ty, z), true);
      }
    });

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (!p.rightButtonDown()) return;
      const picked = this.pickTileExact(p);
      if (!picked) return;

      const path = findPath(this.tileMap, this.player.worldPos, {
        x: picked.tx + 0.5,
        y: picked.ty + 0.5
      });
      this.player.setPath(path);

      this.pathGfx.clear();
      if (path.length > 0) {
        this.pathGfx.fillStyle(0xffffff, 0.95);
        this.pathGfx.lineStyle(1, 0x111827, 0.9);
        for (const wp of path) {
          const wz = this.tileMap[Math.floor(wp.x)]?.[Math.floor(wp.y)]?.surfaceZ ?? 0;
          const wIso = worldToIso(wp.x, wp.y, wz);
          this.pathGfx.fillCircle(wIso.x, wIso.y, 4);
          this.pathGfx.strokeCircle(wIso.x, wIso.y, 4);
        }
      }
    });

    this.scale.on('resize', this.onResize, this);
    this.onResize();
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.remotePlayers.destroy();
      this.chatBubbles.destroy();
      this.unsubs.forEach(unsub => unsub());
      this.unsubs.length = 0;
    });
  }

  sendLocalPlayerMove() {
    if (!this.net) return;
    const { dir, flipX } = this.player.facing;
    this.net.sendMove('RefugeScene', this.player.worldPos.x, this.player.worldPos.y, this.player.worldZ, dir, flipX);
  }

  handleWorldSnapshot(payload: { selfId: string; self: PlayerState; players: PlayerState[] }) {
    const { selfId, self, players } = payload;
    // Guardar selfId para identificar mensajes propios
    this.net.setSelfId(selfId);
    // Si es la conexión inicial y el zone cambió, guardar para posible reconexión
    if (this.zoneOnConnect === null) {
      this.zoneOnConnect = self.zone;
      this.spawnOnConnect = { x: self.x, y: self.y, z: self.z };
    }
    // Si el snapshot dice que el jugador está en WorldScene (no Refuge),
    // cambiar automáticamente a WorldScene con las coordenadas restauradas
    if (self.zone !== 'RefugeScene') {
      // Es WorldScene: cambiar de escena en lugar de quedarse en Refuge fuera del suelo
      this.scene.start('WorldScene', { x: self.x, y: self.y, z: self.z, dir: self.dir, flipX: self.flipX });
      return;
    }
    // Si snapshot dice RefugeScene y estamos en RefugeScene, mantener escena actual
    // La escena ya está corriendo, solo actualizar estado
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
    this.player.sprite.setDepth(depthKeyTile(self.x, self.y, self.z));
    this.player.sprite.setTint(self.dir === 'SE' ? 0x22c55e : 0x3b82f6);
  }

  pickTileExact(pointer: Phaser.Input.Pointer): { tx: number; ty: number; z: number } | null {
    for (const z of this.surfaceHeights) {
      const surface = isoToWorld(pointer.worldX, pointer.worldY + z * HEIGHT_PX);
      if (surface.x >= 0 && surface.x < ROOM_W && surface.y >= 0 && surface.y < ROOM_H) {
        const tx = Math.floor(surface.x);
        const ty = Math.floor(surface.y);
        if (this.tileMap[tx]?.[ty] && Math.abs(this.tileMap[tx][ty].surfaceZ - z) < 0.01) {
          return { tx, ty, z };
        }
      }
    }
    return null;
  }

  update(_time: number, dt: number) {
    // Si el input focado es el chat, no procesar atajos de movimiento/teclado
    if (isChatInputFocused()) {
      this.remotePlayers.update(dt);
      return;
    }

    this.player.update(
      dt / 1000,
      (wx, wy) => this.tileMap[Math.floor(wx)]?.[Math.floor(wy)]?.surfaceZ ?? 0
    );

    if (this.player.path.length === 0) {
      this.pathGfx.clear();
    }

    // Enviar movimiento del jugador local (~60ms throttle)
    this.sendLocalPlayerMove();

    // Actualizar jugadores remotos
    this.remotePlayers.update(dt);

    // Actualizar burbujas de chat
    this.chatBubbles.update(dt);

    const dx = this.player.worldPos.x - PORTAL_X;
    const dy = this.player.worldPos.y - PORTAL_Y;
    if (Math.hypot(dx, dy) < 0.7) {
      if (!this.isTransitioning) {
        this.isTransitioning = true;
        this.net.sendZone('WorldScene');
        this.scene.start('WorldScene');
      }
      return;
    }

    const debug = document.getElementById('debug');
    if (debug) {
      const hoverTxt = this.hoveredTile
        ? `${this.hoveredTile.tx},${this.hoveredTile.ty} z=${this.hoveredTile.z}`
        : '-';
      debug.innerText =
        `Zone: Refuge\n` +
        `World: ${this.player.worldPos.x.toFixed(1)}, ${this.player.worldPos.y.toFixed(1)}\n` +
        `Z: ${this.player.worldZ.toFixed(2)}\n` +
        `Dir: ${this.player.facing.dir}, flipX: ${this.player.facing.flipX}\n` +
        `Hover: ${hoverTxt}\n` +
        `Path: ${this.player.path.length} pasos\n` +
        `Zoom: ${this.cameras.main.zoom.toFixed(2)}`;
    }
  }

  onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.cameras.main.setZoom(Math.min((w * 0.78) / (ROOM_W * TILE_W), (h * 0.78) / (ROOM_H * TILE_H)));
    const c = worldToIso(ROOM_W / 2, ROOM_H / 2);
    this.cameras.main.centerOn(c.x, c.y);
  }

  destroy() {
    this.remotePlayers.destroy();
    this.unsubs.forEach(unsub => unsub());
    this.unsubs.length = 0;
    if (this.chatContainer) {
      this.chatContainer.remove();
    }
  }
}