/**
 * Development page for the scam classifier.
 *
 * Owns the DOM only. Classification itself runs in a Web Worker so that feature
 * extraction and model execution stay off the main thread.
 */

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (element === null) {
    throw new Error(`Classifier page is missing required element: ${selector}`);
  }
  return element;
}

const textInput = requireElement<HTMLTextAreaElement>('#text-input');
const result = requireElement<HTMLElement>('#result');

function render(message: string): void {
  result.textContent = message;
}

textInput.addEventListener('input', () => {
  const text = textInput.value.trim();
  render(text === '' ? 'Waiting for input.' : 'Classifier not connected yet.');
});

render('Waiting for input.');
