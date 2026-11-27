import { Worker } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import type { Draft } from '../../shared/workspace.js';

export class WorkspaceStore {
  private entries = new Map<string, { worker: Worker; pending: Map<number, { resolve(value: Draft): void; reject(error: Error): void }> }>();
  private sequence = 0;
  constructor(private directory: string, private schema: string) {}
  request(actor: string, action: 'read' | 'save', content?: string): Promise<Draft> {
    if (!actor) return Promise.reject(new Error('Sessão necessária.'));
    let entry = this.entries.get(actor);
    if (!entry) {
      const key = createHash('sha256').update(actor).digest('hex');
      const worker = new Worker(join(__dirname, 'workspace-worker.cjs'), { workerData: { path: join(this.directory, 'accounts', key, 'workspace.sqlite'), schema: this.schema, actor } });
      entry = { worker, pending: new Map() };
      const current = entry;
      const fail = () => {
        for (const pending of current.pending.values()) pending.reject(new Error('Armazenamento local indisponível.'));
        current.pending.clear(); if (this.entries.get(actor) === current) this.entries.delete(actor);
      };
      worker.on('message', (response: { id: number; ok: boolean; draft?: Draft }) => {
        const pending = current.pending.get(response.id); current.pending.delete(response.id);
        if (response.ok && response.draft) pending?.resolve(response.draft);
        else pending?.reject(new Error('Não foi possível salvar o rascunho.'));
      });
      worker.on('error', fail); worker.on('exit', fail); this.entries.set(actor, entry);
    }
    const id = ++this.sequence;
    return new Promise((resolve, reject) => { entry!.pending.set(id, { resolve, reject }); entry!.worker.postMessage({ id, action, content }); });
  }
  async close() {
    const entries = [...this.entries.values()]; this.entries.clear();
    for (const entry of entries) {
      for (const pending of entry.pending.values()) pending.reject(new Error('Sessão encerrada.'));
      entry.pending.clear();
    }
    await Promise.all(entries.map(entry => entry.worker.terminate()));
  }
}
