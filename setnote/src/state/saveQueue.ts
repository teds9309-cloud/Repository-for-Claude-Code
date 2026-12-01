export type SaveStatus = 'idle' | 'saving' | 'error';

export interface SaveOp {
  label: string;
  run: () => Promise<void>;
}

/**
 * 자동 저장 큐. 작업을 순서대로 저장하고, 실패하면 멈춘 채 남은 작업(실패한 것 포함)을 보존한다.
 * 화면의 입력 상태는 그대로 두고, retry()로 이어서 저장한다.
 */
export class SaveQueue {
  private ops: SaveOp[] = [];
  private running = false;
  status: SaveStatus = 'idle';
  lastError: string | null = null;
  private waiters: { resolve: () => void; reject: (e: Error) => void }[] = [];

  constructor(private onChange: (status: SaveStatus, error: string | null) => void) {}

  get pending(): number {
    return this.ops.length;
  }

  push(op: SaveOp) {
    this.ops.push(op);
    if (this.status !== 'error') void this.drain();
  }

  retry() {
    if (this.status === 'error') {
      this.set('idle', null);
      void this.drain();
    }
  }

  /** 모든 작업이 저장될 때까지 대기. 실패 상태면 reject */
  flush(): Promise<void> {
    if (this.ops.length === 0 && !this.running) {
      return this.status === 'error' ? Promise.reject(new Error(this.lastError ?? '저장 실패')) : Promise.resolve();
    }
    return new Promise((resolve, reject) => this.waiters.push({ resolve, reject }));
  }

  private set(status: SaveStatus, error: string | null) {
    this.status = status;
    this.lastError = error;
    this.onChange(status, error);
  }

  private async drain() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.ops.length > 0) {
        this.set('saving', null);
        const op = this.ops[0];
        try {
          await op.run();
          this.ops.shift();
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          this.set('error', `${op.label}: ${msg}`);
          const w = this.waiters.splice(0);
          w.forEach((x) => x.reject(new Error(this.lastError ?? '저장 실패')));
          return;
        }
      }
      this.set('idle', null);
      const w = this.waiters.splice(0);
      w.forEach((x) => x.resolve());
    } finally {
      this.running = false;
    }
  }
}
