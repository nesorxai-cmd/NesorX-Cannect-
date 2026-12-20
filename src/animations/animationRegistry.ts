export interface RegisteredAnimation {
  id: string;
  category:
    | 'scroll'
    | 'mouse'
    | 'page'
    | 'grid'
    | 'carousel'
    | 'hero'
    | 'webgl'
    | 'background'
    | 'navigation'
    | 'hover'
    | 'text'
    | '3d'
    | 'physics'
    | 'svg';
  paused: boolean;
  pause?: () => void;
  resume?: () => void;
  destroy?: () => void;
}

class AnimationRegistry {
  private registry = new Map<string, RegisteredAnimation>();
  private visibilityAttached = false;

  constructor() {
    this.attachVisibilityListener();
  }

  private attachVisibilityListener() {
    if (typeof document === 'undefined' || this.visibilityAttached) return;
    this.visibilityAttached = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.pauseAllDecorative();
      } else {
        this.resumeAllDecorative();
      }
    });
  }

  register(entry: RegisteredAnimation): () => void {
    const existing = this.registry.get(entry.id);
    if (existing?.destroy) {
      existing.destroy();
    }
    this.registry.set(entry.id, entry);
    return () => {
      const curr = this.registry.get(entry.id);
      if (curr === entry) {
        curr.destroy?.();
        this.registry.delete(entry.id);
      }
    };
  }

  pauseAllDecorative(): void {
    this.registry.forEach((item) => {
      if (item.category === 'background' || item.category === 'webgl') {
        item.paused = true;
        item.pause?.();
      }
    });
  }

  resumeAllDecorative(): void {
    this.registry.forEach((item) => {
      if (item.category === 'background' || item.category === 'webgl') {
        item.paused = false;
        item.resume?.();
      }
    });
  }

  getSummary(): { total: number; categories: string[] } {
    const cats = new Set<string>();
    this.registry.forEach((v) => cats.add(v.category));
    return { total: this.registry.size, categories: Array.from(cats) };
  }
}

export const animationRegistry = new AnimationRegistry();
