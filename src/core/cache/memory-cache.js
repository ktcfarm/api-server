const DEFAULT_TTL_MS = 30 * 1000;
const DEFAULT_MAX_ENTRIES = 500;

export class MemoryCache {
  constructor({ defaultTtlMs = DEFAULT_TTL_MS, maxEntries = DEFAULT_MAX_ENTRIES } = {}) {
    this.defaultTtlMs = defaultTtlMs;
    this.maxEntries = maxEntries;
    this.store = new Map();
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) return null;

    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return null;
    }

    return entry.value;
  }

  set(key, value, ttlMs = this.defaultTtlMs) {
    const now = Date.now();

    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      for (const [k, v] of this.store.entries()) {
        if (v.expiresAt <= now) {
          this.store.delete(k);
        }
      }
      if (this.store.size >= this.maxEntries) {
        const oldestKey = this.store.keys().next().value;
        if (oldestKey !== undefined) {
          this.store.delete(oldestKey);
        }
      }
    }

    this.store.set(key, {
      value,
      expiresAt: now + Math.max(0, Number(ttlMs) || this.defaultTtlMs),
    });

    return value;
  }

  invalidate(key) {
    return this.store.delete(key);
  }

  invalidatePrefix(prefix) {
    let removed = 0;
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  clear() {
    this.store.clear();
  }

  get size() {
    return this.store.size;
  }
}

export const marketplaceCache = new MemoryCache({
  defaultTtlMs: 30 * 1000,
  maxEntries: 500,
});

export function invalidateMarketplaceCache() {
  marketplaceCache.clear();
}
