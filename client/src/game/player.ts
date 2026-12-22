import Phaser from 'phaser';
import { worldToIso, getFacing, depthKeyEntity } from '@shared/data';

export class Player {
  public worldPos: { x: number; y: number };
  public worldZ: number = 0;
  public path: { x: number; y: number }[] = [];
  public sprite: Phaser.GameObjects.Sprite;
  public facing: { dir: 'SE' | 'NE'; flipX: boolean } = { dir: 'SE', flipX: false };
  private scene: Phaser.Scene;
  private speed = 4; // tiles per second

  constructor(scene: Phaser.Scene, textureKey: string, startX: number = 0, startY: number = 0) {
    this.scene = scene;
    this.worldPos = { x: startX, y: startY };
    this.sprite = scene.add.sprite(0, 0, textureKey).setOrigin(0.5, 1);
  }

  update(dt: number, getSurfaceZ?: (wx: number, wy: number) => number) {
    if (this.path.length > 0) {
      const target = this.path[0];
      const dx = target.x - this.worldPos.x;
      const dy = target.y - this.worldPos.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const step = this.speed * dt;
      if (dist > step) {
        this.worldPos.x += (dx / dist) * step;
        this.worldPos.y += (dy / dist) * step;
        const vIso = worldToIso((dx / dist) * this.speed, (dy / dist) * this.speed);
        this.facing = getFacing(vIso.x, vIso.y);
      } else {
        this.worldPos = { ...target };
        this.path.shift();
      }
    }
    if (getSurfaceZ) {
      const targetZ = getSurfaceZ(this.worldPos.x, this.worldPos.y);
      this.worldZ += (targetZ - this.worldZ) * Math.min(1, dt * 15);
    }
    const isoPos = worldToIso(this.worldPos.x, this.worldPos.y, this.worldZ);
    this.sprite.setPosition(isoPos.x, isoPos.y);
    this.sprite.setFlipX(this.facing.flipX);
    this.sprite.setDepth(depthKeyEntity(this.worldPos.x, this.worldPos.y, this.worldZ));
    this.sprite.setTint(this.facing.dir === 'SE' ? 0x22c55e : 0x3b82f6);
  }

  setPath(points: { x: number; y: number }[]) { this.path = points; }
}
