import Phaser from 'phaser';
import { worldToIso } from '@shared/data';
import type { PlayerState, FacingDir } from '@shared/data';

export class RemotePlayerEntry {
  sprite: Phaser.GameObjects.Sprite;
  graphics: Phaser.GameObjects.Graphics;
  nameText: Phaser.GameObjects.Text;
  target: { x: number; y: number; z: number; dir: FacingDir; flipX: boolean };
  current: { x: number; y: number; z: number; dir: FacingDir; flipX: boolean };
  constructor(scene: Phaser.Scene, id: string, x: number, y: number, z: number, dir: FacingDir, flipX: boolean, color: number) {
    const iso = worldToIso(x, y, z);
    this.sprite = scene.add.sprite(iso.x, iso.y, 'playerPlaceholder').setOrigin(0.5, 1);
    this.sprite.setTint(color);
    this.graphics = scene.add.graphics();
    this.nameText = scene.add.text(iso.x, iso.y, '', { font: '10px Arial', color: '#fff' }).setOrigin(0.5, 0);
    this.target = { x, y, z, dir, flipX };
    this.current = { x: x, y: y, z, dir, flipX };
  }
  update(dt: number, worldToIsoFn: (x: number, y: number, z: number) => { x: number; y: number }) {
    // Interpolación suave lerp hacia el target
    const tx = this.target.x;
    const ty = this.target.y;
    this.current.x += (tx - this.current.x) * Math.min(dt * 5, 1);
    this.current.y += (ty - this.current.y) * Math.min(dt * 5, 1);
    const iso = worldToIsoFn(this.current.x, this.current.y, this.current.z);
    this.sprite.setPosition(iso.x, iso.y);
    this.sprite.setFlipX(this.current.flipX);
    this.nameText.setPosition(iso.x, iso.y - 12);
  }
  remove() {
    this.sprite.destroy();
    this.graphics.destroy();
    this.nameText.destroy();
  }
}

export class RemotePlayersManager {
  private players = new Map<string, RemotePlayerEntry>();
  private worldToIso: (x: number, y: number, z: number) => { x: number; y: number };
  private nextId = 0;
  declare scene: Phaser.Scene;

  constructor(scene: Phaser.Scene, worldToIsoFn: (x: number, y: number, z: number) => { x: number; y: number }) {
    this.worldToIso = worldToIsoFn;
    this.scene = scene;
  }

  syncSnapshot(players: PlayerState[]) {
    // Remover jugadores que ya no están
    for (const [id, entry] of this.players.entries()) {
      if (!players.some(p => p.id === id)) {
        entry.remove();
        this.players.delete(id);
      }
    }
    // Actualizar/agregar jugadores
    for (const p of players) {
      if (!this.players.has(p.id)) {
        const color = p.color || 0x6366f1;
        this.players.set(p.id, new RemotePlayerEntry(this.scene, p.id, p.x, p.y, p.z, p.dir, p.flipX, color));
      } else {
        const entry = this.players.get(p.id)!;
        entry.target = { x: p.x, y: p.y, z: p.z, dir: p.dir, flipX: p.flipX };
      }
    }
  }

  upsert(player: PlayerState) {
    if (!this.players.has(player.id)) {
      const color = player.color || 0x6366f1;
      this.players.set(player.id, new RemotePlayerEntry(this.scene, player.id, player.x, player.y, player.z, player.dir, player.flipX, color));
    } else {
      const entry = this.players.get(player.id)!;
      entry.target = { x: player.x, y: player.y, z: player.z, dir: player.dir, flipX: player.flipX };
    }
  }

  remove(id: string) {
    const entry = this.players.get(id);
    if (entry) {
      entry.remove();
      this.players.delete(id);
    }
  }

  update(dt: number) {
    for (const entry of this.players.values()) {
      entry.update(dt, this.worldToIso);
    }
    // Depth sorting consistente: jugadores locales primero, luego remotos por distancia al cámara
    const isoCenter = this.worldToIso(0, 0, 0);
    const sorted = Array.from(this.players.values()).sort((a, b) => {
      const distA = Math.hypot(a.sprite.x - isoCenter.x, a.sprite.y - isoCenter.y);
      const distB = Math.hypot(b.sprite.x - isoCenter.x, b.sprite.y - isoCenter.y);
      return distA - distB;
    });
    for (let i = 0; i < sorted.length; i++) {
      sorted[i].sprite.setDepth(100000 + i);
    }
  }

  clear() {
    for (const entry of this.players.values()) {
      entry.remove();
    }
    this.players.clear();
  }

  getScreenAnchor(id: string): { x: number; y: number } | null {
    const entry = this.players.get(id);
    if (!entry) return null;
    // entry.sprite ya está en coordenadas isométricas de pantalla; usar directamente
    // Offset unificado: sprite.y - displayHeight * originY - 10 (mismo que local)
    const s = entry.sprite;
    return { x: s.x, y: s.y - s.displayHeight * s.originY - 10 };
  }

  destroy() {
    this.clear();
  }
}