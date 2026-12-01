import { SaveQueue } from '../src/state/saveQueue';

describe('자동 저장 큐', () => {
  test('순서대로 저장, 실패하면 멈추고 남은 작업 보존, 다시 시도로 이어서 저장', async () => {
    const saved: string[] = [];
    const statuses: string[] = [];
    let failOnce = true;
    const q = new SaveQueue((s) => statuses.push(s));
    q.push({ label: 'a', run: async () => void saved.push('a') });
    q.push({
      label: 'b',
      run: async () => {
        if (failOnce) {
          failOnce = false;
          throw new Error('디스크 오류');
        }
        saved.push('b');
      },
    });
    q.push({ label: 'c', run: async () => void saved.push('c') });
    await expect(q.flush()).rejects.toThrow('b: 디스크 오류');
    expect(saved).toEqual(['a']);
    expect(q.status).toBe('error');
    expect(q.pending).toBe(2);

    // 실패 상태에서 새 입력도 큐에 보존 (실행은 다시 시도 때)
    q.push({ label: 'd', run: async () => void saved.push('d') });
    expect(saved).toEqual(['a']);

    q.retry();
    await q.flush();
    expect(saved).toEqual(['a', 'b', 'c', 'd']);
    expect(q.status).toBe('idle');
    expect(statuses).toContain('error');
  });
});
