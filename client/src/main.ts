import Phaser from 'phaser';
import { TILE_W, TILE_H, worldToIso } from '@shared/data';
import { RefugeScene } from './scenes/RefugeScene';
import { WorldScene } from './scenes/WorldScene';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game',
  pixelArt: true,
  roundPixels: true,
  backgroundColor: '#1e2430',
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: '100%',
    height: '100%',
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  scene: [RefugeScene, WorldScene]
};

new Phaser.Game(config);