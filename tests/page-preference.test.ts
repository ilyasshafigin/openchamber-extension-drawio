import { expect, test } from 'bun:test';
import { createPagePreference } from '../src/page-preference';

const pages = [{ stableId: 'first' }, { stableId: 'second' }];
const tick = () => new Promise((resolve) => setTimeout(resolve, 10));

test('persists a stable page ID per project and file in device storage', async () => {
  const values = new Map<string, string>();
  const storage = {
    get: async (key: string, options: { scope: 'device' }) => { expect(options.scope).toBe('device'); return values.get(key); },
    set: async (key: string, value: string, options: { scope: 'device' }) => { expect(options.scope).toBe('device'); values.set(key, value); },
    delete: async (key: string, options: { scope: 'device' }) => { expect(options.scope).toBe('device'); values.delete(key); },
  };
  const viewer = createPagePreference(storage);
  viewer.ready('/project', true); viewer.open('diagram.drawio'); viewer.pages(pages, () => {});
  viewer.select(1); await tick();
  const restored: number[] = [];
  viewer.open('diagram.drawio'); viewer.pages([pages[1]!, pages[0]!], (index) => restored.push(index));
  await tick(); expect(restored).toEqual([0]);
  viewer.open('other.drawio'); viewer.pages(pages, (index) => restored.push(index));
  await tick(); expect(restored).toEqual([0]);
  viewer.ready('/other-project', true); viewer.open('diagram.drawio'); viewer.pages(pages, (index) => restored.push(index));
  await tick(); expect(restored).toEqual([0]);
});

test('late restore cannot override a new file or a user selection', async () => {
  const pending: ((value: unknown) => void)[] = [];
  const viewer = createPagePreference({
    get: () => new Promise((resolve) => pending.push(resolve)),
    set: async () => {},
    delete: async () => {},
  });
  const restored: number[] = [];
  viewer.ready('/project', true); viewer.open('a.drawio'); viewer.pages(pages, (index) => restored.push(index));
  await tick(); viewer.open('b.drawio'); viewer.pages(pages, (index) => restored.push(index));
  await tick(); pending[0]!('second'); viewer.select(0); pending[1]!('second');
  await tick(); expect(restored).toEqual([]);
});

test('missing, ambiguous and failed preferences leave the default page untouched', async () => {
  let value: unknown = 'missing';
  let reads = 0;
  const viewer = createPagePreference({
    get: async () => { reads++; if (value === 'error') throw new Error('unavailable'); return value; },
    set: async () => { throw new Error('unavailable'); },
    delete: async () => { throw new Error('unavailable'); },
  });
  const restored: number[] = [];
  viewer.open('a.drawio'); viewer.pages(pages, (index) => restored.push(index));
  await tick(); expect(reads).toBe(0);
  viewer.ready('/project', true); await tick();
  value = 'first'; viewer.open('a.drawio'); viewer.pages([pages[0]!, pages[0]!], (index) => restored.push(index));
  await tick(); viewer.select(0);
  value = 'error'; viewer.open('a.drawio'); viewer.pages(pages, (index) => restored.push(index));
  await tick(); viewer.select(1); await tick();
  expect(restored).toEqual([]);
});

test('selecting a page without a unique ID clears the previously stored choice', async () => {
  const values = new Map<string, string>();
  const storage = {
    get: async (key: string) => values.get(key),
    set: async (key: string, value: string) => { values.set(key, value); },
    delete: async (key: string) => { values.delete(key); },
  };
  const viewer = createPagePreference(storage);
  const restored: number[] = [];
  viewer.ready('/project', true);
  for (const nonPersistable of [[{}, ...pages], [pages[0]!, pages[0]!, pages[1]!]]) {
    viewer.open('a.drawio'); viewer.pages(pages, () => {}); viewer.select(1); await tick();
    expect(values.size).toBe(1);
    viewer.open('a.drawio'); viewer.pages(nonPersistable, () => {}); viewer.select(0); await tick();
    expect(values.size).toBe(0);
    viewer.open('a.drawio'); viewer.pages(pages, (index) => restored.push(index)); await tick();
    expect(restored).toEqual([]);
  }
});

test('late host readiness does not restore over a manual selection and saves it', async () => {
  const values = new Map<string, string>();
  const storage = {
    get: async (key: string) => values.get(key),
    set: async (key: string, value: string) => { values.set(key, value); },
    delete: async (key: string) => { values.delete(key); },
  };
  const first = createPagePreference(storage);
  first.ready('/project', true); first.open('a.drawio'); first.pages(pages, () => {}); first.select(1); await tick();
  const restored: number[] = [];
  const second = createPagePreference(storage);
  second.open('a.drawio'); second.pages(pages, (index) => restored.push(index)); second.select(0);
  second.ready('/project', true); await tick();
  expect(restored).toEqual([]);
  second.open('a.drawio'); second.pages(pages, (index) => restored.push(index)); await tick();
  expect(restored).toEqual([0]);
});
