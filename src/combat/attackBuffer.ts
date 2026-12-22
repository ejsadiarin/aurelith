/**
 * The basic attack's input buffer (#86): a press made while the hero is still
 * recovering waits up to `ATTACK_BUFFER` s and fires as soon as they are ready.
 * Pure: no rendering, no time source; the caller feeds `dt`.
 */
export const ATTACK_BUFFER = 0.25;

export class AttackBuffer {
  /** Seconds left on a buffered press (0: none). */
  left = 0;

  press(): void {
    this.left = ATTACK_BUFFER;
  }

  clear(): void {
    this.left = 0;
  }

  update(dt: number): void {
    this.left = Math.max(0, this.left - dt);
  }

  /** Should the buffered press fire now? `ready`: off cooldown and able to act. */
  wantsFire(ready: boolean): boolean {
    return ready && this.left > 0;
  }
}
