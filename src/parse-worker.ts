import { preprocess } from './preprocess';
const worker = globalThis as unknown as { onmessage: ((event: MessageEvent<string>) => void) | null; postMessage(value: unknown): void };
worker.onmessage = (event) => {
  try { worker.postMessage({ ok: true, document: preprocess(event.data) }); }
  catch (error) { worker.postMessage({ ok: false, error: error instanceof Error ? error.message : 'Could not parse the diagram.' }); }
};
