/**
 * Development page for the scam classifier.
 *
 * Owns the DOM only. Classification runs in a Web Worker so that feature
 * extraction and model execution stay off the main thread.
 */

import type { ClassifyRequest, ResultMessage, WorkerMessage } from '../worker/protocol';

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (element === null) {
    throw new Error(`Classifier page is missing required element: ${selector}`);
  }
  return element;
}

const textInput = requireElement<HTMLTextAreaElement>('#text-input');
const result = requireElement<HTMLElement>('#result');

const worker = new Worker(new URL('../worker/classifier.worker.ts', import.meta.url), {
  type: 'module',
});

// Responses can arrive out of order; only the newest request is worth showing.
let latestRequestId = 0;

function render(message: string): void {
  result.textContent = message;
}

function renderResult(response: ResultMessage): void {
  render(
    [
      `label:       ${response.label}`,
      `probability: ${response.probability.toFixed(3)}`,
      `total:       ${response.totalMs.toFixed(2)} ms`,
    ].join('\n'),
  );
}

worker.addEventListener('message', (event: MessageEvent<WorkerMessage>) => {
  const message = event.data;
  if (message.type === 'startup-error') render(`Classifier failed to start: ${message.message}`);
  if (message.type === 'classify-error' && message.id === latestRequestId) render(`Classification failed: ${message.message}`);
  if (message.type === 'result' && message.id === latestRequestId) renderResult(message);
});

worker.addEventListener('error', (event) => {
  render(`Classifier Worker failed: ${event.message}`);
});

textInput.addEventListener('input', () => {
  const text = textInput.value.trim();

  if (text === '') {
    render('Waiting for input.');
    return;
  }

  latestRequestId += 1;
  const request: ClassifyRequest = { id: latestRequestId, text };
  worker.postMessage(request);
});

render('Waiting for input.');
