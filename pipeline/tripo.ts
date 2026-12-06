// npm run tripo -- <id> [<id> ...]        image assets/concept/<id>.png → 3D → assets/raw/<id>.glb
// npm run tripo -- <id> --task <task_id>  only poll + download an existing task (no new credits)
// npm run tripo -- <id> --rig-from <generation task_id>   resume a `rig:` chain after the 3D step
// npm run tripo -- <id> --retarget-from <rig task_id>     resume it after the skeleton step
// A prompt file with `rig: { animations: [...] }` chains: 3D → rig check (free) → auto-rig → animations,
// and assets/raw/<id>.glb is the rigged, animated model.
// Tripo API v3 (developers.tripo3d.ai). Every created task costs credits: no automatic retries,
// at most MAX_TASKS new tasks per run, every task id is logged in pipeline/costs.csv right away.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadPrompt } from './prompt';

const BASE = 'https://openapi.tripo3d.ai/v3';
/** Per-run cap. CLAUDE.md: a batch of more than 10 assets needs Oli's OK first. */
export const MAX_TASKS = 10;
const POLL_MS = 5000;
const TIMEOUT_MS = 15 * 60 * 1000;
export const DEFAULT_TASK = {
  model: 'v3.1-20260211',
  texture: true,
  pbr: true,
  texture_quality: 'standard',
  // Without it Tripo returns ~1.4M tris; the docs advise not going below 20k. optimize.ts cuts further.
  face_limit: 20000,
};

type Api<T> = { code: number; data?: T; message?: string };

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const key = process.env.TRIPO_API_KEY;
  if (!key) throw new Error('TRIPO_API_KEY is missing in .env');
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, ...init.headers },
  });
  const json = (await res.json().catch(() => null)) as Api<T> | null;
  if (!res.ok || !json || json.code !== 0 || !json.data)
    throw new Error(
      `tripo ${path} failed (${res.status}, code ${json?.code}): ${json?.message ?? ''}`,
    );
  return json.data;
}

function log(id: string, task: string, units: string) {
  if (!existsSync('pipeline/costs.csv'))
    writeFileSync('pipeline/costs.csv', 'date,provider,asset,task,units\n');
  appendFileSync(
    'pipeline/costs.csv',
    `${new Date().toISOString()},tripo,${id},${task},${units}\n`,
  );
}

/** The task body: defaults, then the prompt file's `tripo:` block (minus pipeline-only keys). */
export function taskBody(tripo: Record<string, unknown> | undefined, input: string) {
  const rest = { ...tripo };
  delete rest.mode;
  return { ...DEFAULT_TASK, ...rest, input };
}

async function create(id: string): Promise<string> {
  const p = loadPrompt(id);
  const img = `assets/concept/${id}.png`;
  if (!existsSync(img)) throw new Error(`${img} not found (make the reference image first)`);
  const form = new FormData();
  form.append('file', new Blob([readFileSync(img)], { type: 'image/png' }), `${id}.png`);
  const { file_token } = await api<{ file_token: string }>('/files', {
    method: 'POST',
    body: form,
  });
  const body = taskBody(p.tripo as Record<string, unknown> | undefined, file_token);
  const { task_id } = await api<{ task_id: string }>('/generation/image-to-model', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  log(id, task_id, 'created'); // before polling, so a crash never loses a paid task
  console.log(`${id}: task ${task_id} (${body.model})`);
  return task_id;
}

/** Optional `rig:` block in the prompt file (characters). */
type Rig = { model?: string; spec?: string; animations: string[] };
// v1.0 is the only rig version with sit / wait / gesture presets (the v3.0 rig has 11 basic ones).
const RIG_DEFAULT = { model: 'v1.0-20240301', rig_type: 'biped', spec: 'tripo', out_format: 'glb' };
/** Credits per step (developers.tripo3d.ai/en/pricing): rig 25, each animation 10. */
export const rigCost = (r: Rig | undefined) => (r ? 25 + 10 * r.animations.length : 0);

async function post(path: string, body: unknown): Promise<string> {
  const { task_id } = await api<{ task_id: string }>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return task_id;
}

type Task = {
  status: string;
  progress?: number;
  error_code?: number;
  error_message?: string;
  credits_consumed?: number;
  output?: { model_url?: string; riggable?: boolean; rig_type?: string };
};

async function wait(id: string, taskId: string): Promise<Task> {
  const end = Date.now() + TIMEOUT_MS;
  let t: Task;
  for (;;) {
    t = await api<Task>(`/tasks/${taskId}`);
    if (!['queued', 'running'].includes(t.status)) break;
    if (Date.now() > end)
      throw new Error(
        `${id}: still ${t.status} after 15 min. Resume: npm run tripo -- ${id} --task ${taskId}`,
      );
    process.stdout.write(`\r${id}: ${t.status} ${t.progress ?? 0}%   `);
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
  console.log();
  if (t.status !== 'success' || !t.output)
    throw new Error(
      `${id}: task ${taskId} ${t.status} (${t.error_code ?? ''} ${t.error_message ?? ''})`,
    );
  return t;
}

async function finish(id: string, taskId: string) {
  const t = await wait(id, taskId);
  if (!t.output?.model_url) throw new Error(`${id}: task ${taskId} has no model`);
  const buf = Buffer.from(await (await fetch(t.output.model_url)).arrayBuffer());
  if (buf.subarray(0, 4).toString() !== 'glTF') throw new Error(`${id}: download is not a GLB`);
  mkdirSync('assets/raw', { recursive: true });
  writeFileSync(`assets/raw/${id}.glb`, buf);
  log(id, taskId, String(t.credits_consumed ?? '?'));
  console.log(
    `${id}: saved assets/raw/${id}.glb (${(buf.length / 1e6).toFixed(1)} MB, ${t.credits_consumed} credits)`,
  );
}

/** Skeleton, then animations, from a finished generation task. Downloads the animated model. */
async function rig(id: string, rig: Rig, genTask?: string, rigTask?: string) {
  if (!rigTask) {
    if (!genTask) throw new Error(`${id}: no generation task`);
    const check = await wait(id, await post('/animations/rig-check', { input: genTask }));
    if (!check.output?.riggable) throw new Error(`${id}: Tripo says the model cannot be rigged`);
    const opts: Partial<Rig> = { ...rig };
    delete opts.animations;
    rigTask = await post('/animations/rig', { ...RIG_DEFAULT, ...opts, input: genTask });
    log(id, rigTask, 'created');
    console.log(`${id}: rig task ${rigTask}`);
    const t = await wait(id, rigTask);
    log(id, rigTask, String(t.credits_consumed ?? '?'));
  }
  if (rig.animations.length > 5) throw new Error(`${id}: Tripo takes at most 5 animations`);
  // In place: the game moves the guest itself (PLAN M5: root motion in code).
  const anim = await post('/animations/retarget', {
    input: rigTask,
    animations: rig.animations,
    out_format: 'glb',
    animate_in_place: true,
  });
  log(id, anim, 'created');
  console.log(`${id}: animation task ${anim}. Resume: npm run tripo -- ${id} --task ${anim}`);
  await finish(id, anim);
}

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const args = process.argv.slice(2);
  for (const flag of ['--rig-from', '--retarget-from']) {
    const fi = args.indexOf(flag);
    if (fi < 0) continue;
    const [id] = args;
    const task = args[fi + 1];
    const r = id && (loadPrompt(id).rig as Rig | undefined);
    if (!id || !task || !r)
      throw new Error(`usage: npm run tripo -- <id> ${flag} <task_id> (needs rig:)`);
    return flag === '--rig-from' ? rig(id, r, task) : rig(id, r, undefined, task);
  }
  const ti = args.indexOf('--task');
  if (ti >= 0) {
    const [id] = args;
    const task = args[ti + 1];
    if (!id || ti === 0 || !task) throw new Error('usage: npm run tripo -- <id> --task <task_id>');
    return finish(id, task);
  }
  if (!args.length) throw new Error('usage: npm run tripo -- <id> [<id> ...]');
  if (args.length > MAX_TASKS)
    throw new Error(`${args.length} assets: the cap is ${MAX_TASKS} per run`);
  const bal = await api<{ balance: number }>('/account/balance');
  console.log(`balance: ${bal.balance} credits`);
  // About 30-40 credits per textured task, plus the rig chain (developers.tripo3d.ai/en/pricing).
  const need = args.reduce((n, id) => n + 40 + rigCost(loadPrompt(id).rig as Rig | undefined), 0);
  if (bal.balance < need) throw new Error(`not enough credits: ${need} needed`);
  let failed = 0;
  // One at a time: a failure stops nothing else, and nothing is retried.
  for (const id of args) {
    try {
      const r = loadPrompt(id).rig as Rig | undefined;
      const task = await create(id);
      if (r) {
        const t = await wait(id, task);
        log(id, task, String(t.credits_consumed ?? '?'));
        console.log(
          `${id}: 3D done. Resume after a failure: npm run tripo -- ${id} --rig-from ${task}`,
        );
        await rig(id, r, task);
      } else await finish(id, task);
    } catch (e) {
      failed++;
      console.error((e as Error).message);
    }
  }
  if (failed) process.exit(1);
}

if (process.argv[1]?.endsWith('tripo.ts'))
  main().catch((e: Error) => {
    console.error(e.message);
    process.exit(1);
  });
