export class MetricsReporter {
  private counts: Record<string, number> = {};

  increment(event: string): void {
    this.counts[event] = (this.counts[event] ?? 0) + 1;
  }

  get(event: string): number {
    return this.counts[event] ?? 0;
  }

  reset(): void {
    this.counts = {};
  }
}
