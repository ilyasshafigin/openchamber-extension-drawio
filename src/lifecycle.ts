export interface LifecycleHost {
  onFileOpen(listener: (file: { path?: string; encoding: string; content?: string }) => void): unknown;
  onFileSnapshot(listener: (purpose: 'save' | 'handoff') => { content: string; version: string }): unknown;
  reportFileChange(state: { dirty: boolean; edited: boolean }): void;
  reportFileUnsupported(): void;
}
export function bindReadOnly(host: LifecycleHost, open: (text: string | undefined, path?: string) => void): void {
  let original: string | undefined;
  let sequence = 0;
  let version = 'original-0';
  host.onFileSnapshot((purpose) => {
    if (purpose === 'save') throw new Error('The Draw.io viewer is read-only. Edit the file in the source view.');
    if (original === undefined) throw new Error('Diagram text has not been received yet.');
    return { content: original, version };
  });
  host.onFileOpen((file) => {
    original = undefined;
    host.reportFileChange({ dirty: false, edited: false });
    if (file.encoding !== 'text' || typeof file.content !== 'string') { open(undefined); host.reportFileUnsupported(); return; }
    original = file.content; version = `original-${++sequence}`;
    open(original, file.path);
  });
}
