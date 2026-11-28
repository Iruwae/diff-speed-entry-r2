import { setFlagsFromString } from 'node:v8';
setFlagsFromString('--no-incremental-marking');

import * as fs from 'node:fs';
import * as path from 'node:path';

const { run } = await import('./solve.js');

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const cases = JSON.parse(fs.readFileSync(path.join(inputDir, 'cases.json'), 'utf8'));

const answers = [];
for (const c of cases) answers.push(run(c.input));

fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(path.join(outputDir, 'answers.json'), JSON.stringify(answers));
