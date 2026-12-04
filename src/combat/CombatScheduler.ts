/**
 * One timeline for delayed combat actions (#3).
 *
 * Replaces the four ad-hoc queues that used to live in Game (strikes, beams,
 * novas, arts). Tasks are ordered by due time and insertion order, so the same
 * seed and inputs produce the same damage sequence.
 */
export interface ScheduledHandle {
  cancel(): void;
}

interface Task {
  at: number;
  order: number;
  fn: () => void;
  cancelled: boolean;
}

export class CombatScheduler {
  private tasks: Task[] = [];
  private now = 0;
  private nextOrder = 0;

  get time(): number {
    return this.now;
  }

  get pending(): number {
    return this.tasks.reduce((count, task) => count + (task.cancelled ? 0 : 1), 0);
  }

  schedule(delay: number, fn: () => void): ScheduledHandle {
    const task: Task = {
      at: this.now + Math.max(0, delay),
      order: this.nextOrder++,
      fn,
      cancelled: false,
    };
    this.tasks.push(task);
    return {
      cancel: () => {
        task.cancelled = true;
      },
    };
  }

  update(dt: number): void {
    this.now += Math.max(0, dt);
    if (this.tasks.length === 0) return;
    const due: Task[] = [];
    const remaining: Task[] = [];
    for (const task of this.tasks) {
      if (task.cancelled) continue;
      if (task.at <= this.now) due.push(task);
      else remaining.push(task);
    }
    if (due.length === 0) {
      this.tasks = remaining;
      return;
    }
    due.sort((a, b) => a.at - b.at || a.order - b.order);
    this.tasks = remaining;
    for (const task of due) {
      if (!task.cancelled) task.fn();
    }
  }

  clear(): void {
    this.tasks = [];
    this.now = 0;
    this.nextOrder = 0;
  }
}
