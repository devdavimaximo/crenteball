/**
 * Screenshots the 3D match stage in real headless Chrome.
 *
 *   npm run preview:stage                          every scene
 *   npm run preview:stage -- night                 names containing "night"
 *
 * Prints the graphics backend, the frame time and any console error, because
 * a shader that fails to compile usually shows up as a merely "dark" picture.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, '.preview');
const PORT = 5220;
const PHONE = { width: 390, height: 780 };
const DESKTOP = { width: 1280, height: 720 };

const SCENES = [
  { name: 'night-shot', hash: 'type=shot&time=night', view: PHONE },
  { name: 'dusk-freekick', hash: 'type=free-kick&time=dusk&seed=4', view: PHONE },
  { name: 'afternoon-cross', hash: 'type=cross&time=afternoon&seed=2', view: PHONE },
  { name: 'night-rain', hash: 'type=penalty&time=night&rain=0.9', view: PHONE },
  { name: 'night-desktop', hash: 'type=shot&time=night&seed=5', view: DESKTOP },
  { name: 'dusk-rain-desktop', hash: 'type=through-ball&time=dusk&rain=0.7&seed=3', view: DESKTOP },
  { name: 'poses-a', hash: 'lineup=idle,run,ready,keeper,kick&at=0.3&time=afternoon', view: DESKTOP },
  { name: 'poses-b', hash: 'lineup=dive,celebrate,pray,dejected,block&at=1.4&time=night', view: DESKTOP },
  { name: 'webgl-medium', hash: 'type=shot&time=night&quality=medium&webgl=1', view: PHONE },
  { name: 'webgl-low-rain', hash: 'type=shot&time=night&rain=0.8&quality=low&webgl=1', view: PHONE },
];

async function waitForServer(url, attempts = 100) {
  for (let i = 0; i < attempts; i += 1) {
    const up = await fetch(url).then((res) => res.ok).catch(() => false);
    if (up) return;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error('vite nao subiu');
}

const filter = process.argv[2] ?? '';
const scenes = SCENES.filter((scene) => scene.name.includes(filter));
mkdirSync(OUT, { recursive: true });

const vite = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'],
  { cwd: ROOT, stdio: 'ignore' },
);

let failed = false;
let browser;
try {
  await waitForServer(`http://localhost:${PORT}/`);
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'],
  });

  for (const { name, hash, view } of scenes) {
    const page = await browser.newPage({ viewport: view, deviceScaleFactor: 2 });
    const problems = new Set();
    page.on('console', (msg) => {
      if (msg.type() === 'error' || msg.type() === 'warning') problems.add(msg.text().slice(0, 600));
    });
    page.on('pageerror', (error) => problems.add(error.message));

    await page.goto(`http://localhost:${PORT}/#stage&${hash}`);
    const ready = await page
      .waitForFunction(() => document.querySelector('[data-stage]')?.dataset.ready === 'true', null, { timeout: 60000 })
      .then(() => true, () => false);
    await page.waitForTimeout(500);
    const info = await page.evaluate(() => ({ ...document.querySelector('[data-stage]')?.dataset }));
    const image = await page.screenshot({ path: join(OUT, `stage-${name}.png`) });
    // A blank or crashed page compresses to almost nothing; a scene never does.
    const drawn = image.length > 150_000;
    console.log(`${ready && drawn ? 'ok  ' : 'FAIL'} ${name}  ${JSON.stringify(info)}`);
    for (const problem of problems) console.log(`     ${problem}`);
    failed ||= !ready || !drawn;
    await page.close();
  }
} finally {
  await browser?.close();
  vite.kill();
}
process.exit(failed ? 1 : 0);
