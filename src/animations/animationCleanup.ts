export type CleanupCallback = () => void;

class AnimationCleanupManager {
  private entries = new Map<string, Set<CleanupCallback>>();

  register(ownerKey: string, cb: CleanupCallback): () => void {
    let set = this.entries.get(ownerKey);
    if (!set) {
      set = new Set();
      this.entries.set(ownerKey, set);
    }
    set.add(cb);

    return () => {
      set?.delete(cb);
      if (set && set.size === 0) {
        this.entries.delete(ownerKey);
      }
    };
  }

  cleanupOwner(ownerKey: string): void {
    const set = this.entries.get(ownerKey);
    if (!set) return;
    set.forEach((cb) => {
      try {
        cb();
      } catch {
        // Ignore cleanup errors on already-disposed nodes
      }
    });
    set.clear();
    this.entries.delete(ownerKey);
  }

  cleanupAll(): void {
    Array.from(this.entries.keys()).forEach((key) => this.cleanupOwner(key));
  }

  getActiveOwnerCount(): number {
    return this.entries.size;
  }
}

export const animationCleanup = new AnimationCleanupManager();
