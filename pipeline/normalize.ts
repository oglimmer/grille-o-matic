// npm run normalize -- <id>   assets/raw/<id>.glb → assets/raw/<id>.norm.glb, in a windowless Blender.
// Reads height / slots / yaw / parts from pipeline/prompts/<id>.yaml.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { loadPrompt } from './prompt';

const id = process.argv[2];
if (!id) throw new Error('usage: npm run normalize -- <id>');
if (existsSync('.env')) process.loadEnvFile('.env');
const p = loadPrompt(id) as {
  height?: number;
  slots?: number;
  yaw?: number;
  parts?: { name: string; min: number[]; max: number[]; pivot: number[] }[];
};
if (!p.height) throw new Error(`pipeline/prompts/${id}.yaml needs "height" (metres)`);
const blender = process.env.BLENDER_BIN || '/Applications/Blender.app/Contents/MacOS/Blender';
const out = execFileSync(
  blender,
  [
    '-b',
    '--factory-startup',
    '--python',
    'pipeline/blender/normalize.py',
    '--',
    process.cwd(),
    id,
    String(p.height),
    String(p.slots ?? 0),
    // Tripo exports with the front on +X (export_orientation default); the game wants +Z.
    String(p.yaw ?? -90),
    JSON.stringify(p.parts ?? []),
  ],
  { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
);
const line = out.split('\n').find((l) => l.startsWith(`${id}:`));
if (!line) throw new Error(`blender did not finish ${id}:\n${out.slice(-2000)}`);
console.log(line);
