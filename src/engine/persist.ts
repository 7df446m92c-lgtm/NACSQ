// 저장소. 브라우저에서는 IndexedDB, 테스트에서는 메모리.

export interface KV {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  clear(): Promise<void>;
  /** 저장된 전체 (내보내기용) */
  entries(): Promise<[string, unknown][]>;
}

export class MemoryKV implements KV {
  private m = new Map<string, unknown>();
  async get<T>(key: string): Promise<T | undefined> {
    const v = this.m.get(key);
    return v === undefined ? undefined : (structuredClone(v) as T);
  }
  async set(key: string, value: unknown): Promise<void> {
    this.m.set(key, structuredClone(value));
  }
  async clear(): Promise<void> {
    this.m.clear();
  }
  async entries(): Promise<[string, unknown][]> {
    return [...this.m.entries()].map(([k, v]) => [k, structuredClone(v)]);
  }
}

export class IdbKV implements KV {
  private dbp: Promise<IDBDatabase>;
  constructor(name = 'nacsq', private store = 'kv') {
    this.dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(this.store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  private async tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
    const db = await this.dbp;
    return new Promise((resolve, reject) => {
      const t = db.transaction(this.store, mode);
      const req = fn(t.objectStore(this.store));
      req.onsuccess = () => resolve(req.result as T);
      req.onerror = () => reject(req.error);
    });
  }
  get<T>(key: string): Promise<T | undefined> {
    return this.tx<T | undefined>('readonly', (s) => s.get(key));
  }
  async set(key: string, value: unknown): Promise<void> {
    await this.tx('readwrite', (s) => s.put(value, key));
  }
  async clear(): Promise<void> {
    await this.tx('readwrite', (s) => s.clear());
  }
  async entries(): Promise<[string, unknown][]> {
    const keys = await this.tx<IDBValidKey[]>('readonly', (s) => s.getAllKeys());
    const vals = await this.tx<unknown[]>('readonly', (s) => s.getAll());
    return keys.map((k, i) => [String(k), vals[i]]);
  }
}
