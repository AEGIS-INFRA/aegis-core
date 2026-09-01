/**
 * Message contract between the page and the classifier Worker.
 *
 * Requests carry an id because typing fires many of them and postMessage gives
 * no ordering guarantee — the page uses the id to ignore stale responses.
 */

export interface ClassifyRequest {
  id: number;
  text: string;
}

export interface ClassifyResponse {
  id: number;
  label: 'legitimate' | 'scam';
  probability: number;
  totalMs: number;
}
