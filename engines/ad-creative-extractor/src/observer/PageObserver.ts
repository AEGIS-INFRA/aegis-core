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
