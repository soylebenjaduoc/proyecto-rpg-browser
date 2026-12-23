import Phaser from 'phaser';

const MAX_PER_OWNER = 3;
const BUBBLE_LIFE_MS = 4500;
const FADE_DURATION_MS = 600;

interface BubbleStack {
  ownerId: string;
  container: HTMLDivElement;
  bubbles: HTMLDivElement[];
  getAnchor: () => { x: number; y: number } | null;
}

export class ChatBubbleManager {
  private scene: Phaser.Scene;
  private root: HTMLDivElement;
  private stacks = new Map<string, BubbleStack>();

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    this.root = document.createElement('div');
    this.root.style.position = 'fixed';
    this.root.style.inset = '0';
    this.root.style.pointerEvents = 'none';
    this.root.style.overflow = 'hidden';
    this.root.style.zIndex = '50';
    document.body.appendChild(this.root);
  }

  show(ownerId: string, text: string, getAnchor: () => { x: number; y: number } | null): void {
    const clean = text.trim();
    if (!clean) return;

    let stack = this.stacks.get(ownerId);
    if (!stack) {
      const container = document.createElement('div');
      container.style.position = 'fixed';
      container.style.display = 'flex';
      container.style.flexDirection = 'column';
      container.style.alignItems = 'center';
      container.style.gap = '4px';
      container.style.transform = 'translate(-50%, -100%)';
      container.style.pointerEvents = 'none';
      container.style.willChange = 'transform';
      this.root.appendChild(container);

      stack = { ownerId, container, bubbles: [], getAnchor };
      this.stacks.set(ownerId, stack);
    } else {
      stack.getAnchor = getAnchor;
    }

    const bubble = this.createBubble(clean);
    stack.container.appendChild(bubble);
    stack.bubbles.push(bubble);

    this.updateTail(stack);

    if (stack.bubbles.length > MAX_PER_OWNER) {
      const oldest = stack.bubbles.shift();
      if (oldest) oldest.remove();
    }

    this.projectStack(stack);
  }

  private createBubble(text: string): HTMLDivElement {
    const bubble = document.createElement('div');
    bubble.style.background = 'rgba(255, 255, 255, 0.97)';
    bubble.style.border = '1.5px solid #1e293b';
    bubble.style.borderRadius = '8px';
    bubble.style.padding = '4px 10px';
    bubble.style.maxWidth = '190px';
    bubble.style.font = '600 13px/1.25 system-ui, Arial, sans-serif';
    bubble.style.color = '#0f172a';
    bubble.style.wordBreak = 'break-word';
    bubble.style.boxShadow = '0 2px 4px rgba(0, 0, 0, 0.2)';
    bubble.style.whiteSpace = 'pre-wrap';
    bubble.textContent = text;
    bubble.dataset.createdAt = String(Date.now());
    return bubble;
  }

  private updateTail(stack: BubbleStack): void {
    for (let i = 0; i < stack.bubbles.length; i++) {
      const bubble = stack.bubbles[i];
      const isLatest = i === stack.bubbles.length - 1;
      let tail = bubble.querySelector('.bubble-tail') as HTMLDivElement | null;

      if (isLatest) {
        if (!tail) {
          tail = document.createElement('div');
          tail.className = 'bubble-tail';
          tail.style.position = 'absolute';
          tail.style.bottom = '-5px';
          tail.style.left = '50%';
          tail.style.transform = 'translateX(-50%) rotate(45deg)';
          tail.style.width = '10px';
          tail.style.height = '10px';
          tail.style.background = 'rgba(255, 255, 255, 0.97)';
          tail.style.borderRight = '1.5px solid #1e293b';
          tail.style.borderBottom = '1.5px solid #1e293b';
          tail.style.boxShadow = '1px 1px 2px rgba(0, 0, 0, 0.1)';
          bubble.style.position = 'relative';
          bubble.appendChild(tail);
        }
        tail.style.display = 'block';
      } else if (tail) {
        tail.style.display = 'none';
      }
    }
  }

  private projectStack(stack: BubbleStack): void {
    const anchor = stack.getAnchor();
    const cam = this.scene.cameras.main;
    const canvas = this.scene.game.canvas;
    const rect = canvas.getBoundingClientRect();

    if (!anchor) {
      stack.container.style.display = 'none';
      return;
    }

    stack.container.style.display = 'flex';

    const cssX = Math.round(
      rect.left + (anchor.x - cam.worldView.x) * cam.zoom * (rect.width / cam.width)
    );
    const cssY = Math.round(
      rect.top + (anchor.y - cam.worldView.y) * cam.zoom * (rect.height / cam.height)
    );

    stack.container.style.left = `${cssX}px`;
    stack.container.style.top = `${cssY}px`;
  }

  update(dt: number): void {
    const now = Date.now();

    for (const [ownerId, stack] of this.stacks) {
      this.projectStack(stack);

      let hasAlive = false;
      for (let i = stack.bubbles.length - 1; i >= 0; i--) {
        const bubble = stack.bubbles[i];
        const createdAt = Number(bubble.dataset.createdAt);
        const elapsed = now - createdAt;

        if (elapsed >= BUBBLE_LIFE_MS) {
          bubble.remove();
          stack.bubbles.splice(i, 1);
          continue;
        }

        hasAlive = true;
        const remaining = BUBBLE_LIFE_MS - elapsed;
        if (remaining < FADE_DURATION_MS) {
          bubble.style.opacity = String(Math.max(0, remaining / FADE_DURATION_MS));
        }
      }

      if (!hasAlive) {
        stack.container.remove();
        this.stacks.delete(ownerId);
      } else {
        this.updateTail(stack);
      }
    }
  }

  removeOwner(ownerId: string): void {
    const stack = this.stacks.get(ownerId);
    if (stack) {
      stack.container.remove();
      this.stacks.delete(ownerId);
    }
  }

  destroy(): void {
    for (const stack of this.stacks.values()) {
      stack.container.remove();
    }
    this.stacks.clear();
    this.root.remove();
  }
}