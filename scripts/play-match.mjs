/**
 * Plays a real match in a real browser, through the real interface.
 *
 * Creates an athlete, walks onto the pitch, takes every key moment with an
 * actual drag and an actual tap on the moving ball, and checks that full time
 * arrives with the result on the career.
 * It is both the smoke test of the whole match flow and, with the screenshots
 * it leaves in `.preview/`, the way to judge it by eye.
 *
 *   npm run play:match                 3D, whatever the machine supports
 *   npm run play:match -- 2d           the flat fallback
 *   npm run play:match -- medium       forces a quality tier
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, '.preview');
const PORT = 5222;
const URL_ = `http://localhost:${PORT}/`;
const mode = process.argv[2] ?? 'auto';
const VIEW = { width: 390, height: 780 };

mkdirSync(OUT, { recursive: true });
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], {
  cwd: ROOT,
  stdio: 'ignore',
});

let browser;
let exitCode = 0;
try {
  for (let i = 0; i < 100; i += 1) {
    if (await fetch(URL_).then((r) => r.ok).catch(() => false)) break;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: VIEW, deviceScaleFactor: 2 });
  const problems = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text().slice(0, 400)));
  page.on('pageerror', (e) => problems.push(e.message));
  const shoot = (name) => page.screenshot({ path: join(OUT, `play-${mode}-${name}.png`) });

  await page.goto(URL_);
  if (['low', 'medium', 'high'].includes(mode)) {
    await page.evaluate((q) => localStorage.setItem('crenteball.quality', q), mode);
  }
  await page.getByPlaceholder('Como te chamam em campo').fill('Davi');
  const plus = page.getByRole('button', { name: '+' });
  const start = page.getByRole('button', { name: 'Começar carreira' });
  for (let i = 0; i < 200 && (await plus.count()) > 0 && !(await start.isEnabled().catch(() => false)); i += 1) {
    await plus.nth(i % (await plus.count())).click({ timeout: 1000 }).catch(() => undefined);
  }
  await start.click();
  await page.getByText('Jogar a próxima partida').waitFor();
  await page.evaluate((hash) => { window.location.hash = hash; }, mode === '2d' ? '#partida&2d' : '#partida');

  const pitch = page.locator('[data-pitch]');
  await pitch.waitFor({ timeout: 30000 });
  if (mode !== '2d') await page.locator('[data-pitch="3d"][data-ready="true"]').waitFor({ timeout: 60000 });
  await page.waitForTimeout(900);
  await shoot('0-intro');

  /** Taps the ball that is coming, at a spot given in ball radii (x right, y up). */
  const strikeBall = ([cx, cy]) =>
    page.locator('[data-strike="live"] canvas').evaluate((canvas, [x, y]) => {
      const { ballX, ballY, ballR } = canvas.dataset;
      const box = canvas.getBoundingClientRect();
      const at = { clientX: box.left + Number(ballX) + x * ballR, clientY: box.top + Number(ballY) - y * ballR };
      canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, ...at }));
    }, [cx, cy]);

  const fullTime = page.getByText('Fim de jogo');
  let moment = 0;
  while (!(await fullTime.isVisible()) && moment < 12) {
    moment += 1;
    // A downgrade in quality rebuilds the stage; wait for the curtain again.
    if (mode !== '2d') await page.locator('[data-pitch="3d"][data-ready="true"]').waitFor({ timeout: 60000 });
    await page.mouse.click(195, 420);
    await page.waitForTimeout(250);
    // Pull back from the ball, slightly off centre, and let go.
    const pull = [[8, 75], [-22, 100], [15, 190]][moment % 3];
    await page.mouse.move(195, 480);
    await page.mouse.down();
    await page.mouse.move(195 + pull[0], 480 + pull[1], { steps: 8 });
    if (moment <= 2) await shoot(`${moment}-aim`);
    await page.mouse.up();
    await page.waitForTimeout(1000);
    if (moment <= 2) await shoot(`${moment}-strike`);
    // Low on the ball, off to a side, on top; and one left to go by.
    const contact = [[0.05, -0.3], [0.6, 0], [0, 0.6], null][(moment - 1) % 4];
    if (contact) {
      await strikeBall(contact);
      if (moment <= 2) await shoot(`${moment}-contact`);
    }
    if (moment <= 2) {
      await page.waitForTimeout(430);
      await shoot(`${moment}-flight`);
    }
    // While aiming there is no "tap to continue"; its return means "settled".
    await page.getByText('Toque para continuar').waitFor({ timeout: 20000 });
    const banner = (await page.locator('.text-verdict').first().innerText()).trim();
    console.log(`lance ${moment}: ${banner}`);
    await page.waitForTimeout(1500);
    if (moment <= 3 || /GOOO|Assist/.test(banner)) await shoot(`${moment}-outcome`);
    await page.mouse.click(195, 420);
    await page.waitForTimeout(400);
  }

  await fullTime.waitFor({ timeout: 5000 });
  await shoot('9-fulltime');
  const info = await pitch.evaluate((el) => ({ ...el.dataset }));
  await page.getByText('Voltar para casa').click();
  await page.getByText('Rodada jogada').first().waitFor({ timeout: 5000 });
  console.log(`ok: ${moment} lances, partida registrada na carreira  ${JSON.stringify(info)}`);
  if (problems.length > 0) {
    console.log('erros no console:', [...new Set(problems)]);
    exitCode = 1;
  }
} catch (error) {
  console.error(error);
  exitCode = 1;
} finally {
  await browser?.close();
  vite.kill();
}
process.exit(exitCode);
