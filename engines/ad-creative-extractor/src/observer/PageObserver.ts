export interface PageObserverConfig {
  debounceMs: number;        // how long to wait before flushing a mutation batch
  maxBatchSize: number;      // max elements delivered per flush
  observeMutations: boolean; // watch for DOM additions after start()
}

export const DEFAULT_OBSERVER_CONFIG: PageObserverConfig = {
  debounceMs: 100,
  maxBatchSize: 50,
  observeMutations: true,
};

export type CandidateElementCallback = (elements: Element[]) => void;

export class PageObserver {
  private readonly config: PageObserverConfig;
  private callback: CandidateElementCallback | null = null;
  private mutationObserver: MutationObserver | null = null;
  private pending: Element[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(config?: Partial<PageObserverConfig>) {
    this.config = { ...DEFAULT_OBSERVER_CONFIG, ...config };
  }

  start(callback: CandidateElementCallback): void {
    this.callback = callback;
    this.scanDocument();
    if (this.config.observeMutations) {
      this.mutationObserver = new MutationObserver((records) =>
        this.handleMutations(records)
      );
      this.mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
      });
    }
  }

  stop(): void {
    this.mutationObserver?.disconnect();
    this.mutationObserver = null;
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    this.pending = [];
    this.callback = null;
  }

  private scanDocument(): void {
    const elements = Array.from(document.body.querySelectorAll("*")) as Element[];
    if (elements.length > 0) this.callback?.(elements);
  }

  private handleMutations(records: MutationRecord[]): void {
    for (const record of records) {
      for (const node of Array.from(record.addedNodes)) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        const el = node as Element;
        this.pending.push(el);
        for (const child of Array.from(el.querySelectorAll("*"))) {
          this.pending.push(child as Element);
        }
      }
    }
    this.scheduleFlush();
  }

  private scheduleFlush(): void {
    if (this.flushTimer !== null) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.drainPending();
    }, this.config.debounceMs);
  }

  private drainPending(): void {
    while (this.pending.length > 0) {
      const batch = this.pending.splice(0, this.config.maxBatchSize);
      this.callback?.(batch);
    }
  }
}
