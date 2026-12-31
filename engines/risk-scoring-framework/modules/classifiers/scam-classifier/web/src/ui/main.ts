/**
 * Development page for the scam classifier.
 *
 * Owns the DOM only. Classification runs in a Web Worker so that feature
 * extraction and model execution stay off the main thread. The page shows the
 * Worker's startup state, then the label, probability and the Worker's
 * timings for the latest input.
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
const status = requireElement<HTMLElement>('#status');
const result = requireElement<HTMLElement>('#result');

// Responses can arrive out of order; only the newest request is worth showing.
let latestRequestId = 0;

function render(message: string): void {
  result.textContent = message;
}

function ms(value: number): string {
  return `${value.toFixed(2).padStart(8)} ms`;
}

function renderResult(response: ResultMessage): void {
  const stages = Object.entries(response.stages).map(([stage, value]) => `${stage.padEnd(18)}${ms(value)}`);
  render(
    [
      `label        ${response.label}`,
      `probability  ${response.probability.toFixed(4)}`,
      '',
      ...stages,
      `${'total'.padEnd(18)}${ms(response.totalMs)}`,
    ].join('\n'),
  );
}

function classify(): void {
  // The raw value is what gets classified: structural features are measured
  // on the raw string, so trimming here would change them. Trimming only
  // decides whether there is anything to classify.
  const text = textInput.value;
  if (text.trim() === '') {
    latestRequestId += 1;
    render('Waiting for input.');
    return;
  }

  latestRequestId += 1;
  const request: ClassifyRequest = { id: latestRequestId, text };
  worker.postMessage(request);
}

let worker: Worker;
try {
  worker = new Worker(new URL('../worker/classifier.worker.ts', import.meta.url), { type: 'module' });
} catch (error) {
  // No main-thread fallback: classification runs in the Worker or not at all.
  status.textContent = `Classifier unavailable: Web Worker could not be created (${String(error)}).`;
  throw error;
}

worker.addEventListener('message', (event: MessageEvent<WorkerMessage>) => {
  const message = event.data;
  switch (message.type) {
    case 'ready':
      status.textContent =
        `Ready. Model ${message.modelVersion}, schema ${message.schemaVersion}, ` +
        `${message.features.toLocaleString('en')} features, started in ${message.startup.total.toFixed(0)} ms ` +
        `(${Object.entries(message.startup)
          .filter(([phase]) => phase !== 'total')
          .map(([phase, value]) => `${phase} ${value.toFixed(0)}`)
          .join(', ')}).`;
      textInput.disabled = false;
      textInput.focus();
      classify();
      break;
    case 'startup-error':
      status.textContent = `Classifier failed to start: ${message.message}`;
      break;
    case 'classify-error':
      if (message.id === latestRequestId) render(`Classification failed: ${message.message}`);
      break;
    case 'result':
      if (message.id === latestRequestId) renderResult(message);
      break;
  }
});

worker.addEventListener('error', (event) => {
  status.textContent = `Classifier Worker failed: ${event.message}`;
});

textInput.addEventListener('input', classify);

status.textContent = 'Loading classifier…';
render('Waiting for input.');
