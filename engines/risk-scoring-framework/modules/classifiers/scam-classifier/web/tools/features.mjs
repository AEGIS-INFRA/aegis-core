/**
 * Run the TypeScript feature extractor from Node, for parity checks and inspection.
 *
 *   node web/tools/features.mjs training/artifacts/onnx < inputs.jsonl
 *   node web/tools/features.mjs training/artifacts/onnx --text "you have won"
 *
 * Reads `vocab.json`, `idf.json` and `manifest.json` from the exported package.
 * With stdin, each line is `{"id", "text"}` and each output line is every stage
 * for that input: normText, tokens, structural values (unscaled), and the text
 * block as ascending indices with float64 values. `training.scripts.feature_parity`
 * compares this against Python.
 *
 * With `--text`, prints the same stages for one input in a readable form.
 *
 * Plain JavaScript so it needs no Node type definitions; Node 22 strips the
 * types from the `.ts` modules it imports. Tooling only: nothing here ships.
 */

import fs from 'node:fs';
import path from 'node:path';

import { featureVector, textBlock } from '../src/classifier/featureVector.ts';
import { STRUCTURAL_NAMES, structuralFeatures } from '../src/classifier/metaFeatures.ts';
import { normalize } from '../src/classifier/normalize.ts';
import { tokenize } from '../src/classifier/wordNgrams.ts';

function readJson(directory, name) {
  return JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
}

function loadSpace(directory) {
  const keys = readJson(directory, 'vocab.json');
  const manifest = readJson(directory, 'manifest.json');
  return {
    keys,
    space: {
      vocabulary: new Map(keys.map((key, index) => [key, index])),
      idf: readJson(directory, 'idf.json'),
      charNgrams: manifest.charNgrams,
      metaFeatureScale: manifest.metaFeatureScale,
      total: manifest.features.total,
    },
  };
}

function stages(text, space) {
  const normText = normalize(text);
  const block = textBlock(normText, space);
  return {
    normText,
    tokens: tokenize(normText),
    structural: structuralFeatures(text),
    indices: block.indices,
    values: block.values,
    // Built separately so its length check runs on every input.
    length: featureVector(text, space).length,
  };
}

function inspect(text, keys, space) {
  const result = stages(text, space);
  console.log(`normText  ${JSON.stringify(result.normText)}`);
  console.log(`tokens    ${result.tokens.join(' | ')}`);
  console.log(`vector    ${result.length} features, ${result.indices.length} text features active`);
  console.log('\nstructural (unscaled)');
  STRUCTURAL_NAMES.forEach((name, offset) => {
    console.log(`  ${name.padEnd(22)}${result.structural[offset].toFixed(6)}`);
  });
  console.log('\ntext features');
  result.indices.forEach((index, position) => {
    const value = result.values[position].toFixed(6);
    console.log(`  ${String(index).padStart(6)}  ${value}  ${JSON.stringify(keys[index])}`);
  });
}

const [directory, flag, text] = process.argv.slice(2);
if (directory === undefined) {
  console.error('usage: node web/tools/features.mjs <package-dir> [--text "<text>"]');
  process.exit(2);
}
const { keys, space } = loadSpace(directory);

if (flag === '--text') {
  inspect(text ?? '', keys, space);
} else {
  const lines = fs.readFileSync(0, 'utf8').split('\n').filter((line) => line.length > 0);
  const out = lines.map((line) => {
    const { id, text: input } = JSON.parse(line);
    return JSON.stringify({ id, ...stages(input, space) });
  });
  process.stdout.write(out.join('\n') + '\n');
}
