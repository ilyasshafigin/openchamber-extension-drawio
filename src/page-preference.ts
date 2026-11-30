interface Page { stableId?: string }
interface Storage {
  get(key: string, options: { scope: 'device' }): Promise<unknown>;
  set(key: string, value: string, options: { scope: 'device' }): Promise<void>;
  delete(key: string, options: { scope: 'device' }): Promise<void>;
}

// Hash the complete project and file identity to respect the host's key length limit.
async function keyFor(directory: string, path: string): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify([directory, path]));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return `page:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

export function createPagePreference(storage: Storage) {
  let directory: string | null = null;
  let enabled = false;
  let path: string | undefined;
  let pages: Page[] = [];
  let apply: ((index: number) => void) | undefined;
  let generation = 0;
  let selection = 0;
  let pendingSelection: number | undefined;
  let started = false;
  let writes = Promise.resolve();
  const options = { scope: 'device' as const };

  function restore() {
    if (started || selection !== 0 || !enabled || !directory || !path || !apply) return;
    started = true;
    const current = generation;
    const revision = selection;
    void (async () => {
      try {
        const key = await keyFor(directory!, path!);
        const value = await storage.get(key, options);
        if (generation !== current || selection !== revision || typeof value !== 'string') return;
        const matches = pages.flatMap((page, index) => page.stableId === value ? [index] : []);
        if (matches.length === 1) apply?.(matches[0]!);
      } catch { /* Storage is optional; retain the default page. */ }
    })();
  }

  function persistSelection() {
    if (pendingSelection === undefined || !enabled || !directory || !path) return;
    const id = pages[pendingSelection]?.stableId;
    const persistable = !!id && pages.filter((page) => page.stableId === id).length === 1;
    pendingSelection = undefined;
    const selectedDirectory = directory, selectedPath = path;
    writes = writes.then(async () => {
      const key = await keyFor(selectedDirectory, selectedPath);
      if (persistable) await storage.set(key, id!, options);
      else await storage.delete(key, options);
    }).catch(() => {});
  }

  return {
    ready(nextDirectory: string | null, supported: boolean) {
      if (directory !== nextDirectory || enabled !== supported) {
        directory = nextDirectory; enabled = supported; generation++; started = false;
      }
      persistSelection(); restore();
    },
    open(nextPath?: string) {
      generation++; selection = 0; pendingSelection = undefined; started = false; path = nextPath; pages = []; apply = undefined;
    },
    pages(nextPages: Page[], onRestore: (index: number) => void) {
      pages = nextPages; apply = onRestore; restore();
    },
    select(index: number) {
      selection++;
      pendingSelection = index;
      persistSelection();
    },
    dispose() { generation++; path = undefined; apply = undefined; },
  };
}
