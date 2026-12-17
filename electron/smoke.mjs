import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron } from 'playwright-core';
import { link, projectOf } from '../mcp/core.mjs';

test('desktop link, unsaved changes, project files and game ZIP', { timeout: 60000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'dual-grid-ui-'));
  const desert = link(await projectOf({ example: 'desert' })).url;
  const islands = link(await projectOf({ example: 'islands' })).url;
  const app = await _electron.launch({
    args: ['--user-data-dir=' + dir, resolve('.'), desert],
    timeout: 20000,
  });
  t.after(async () => {
    await app
      .evaluate(({ dialog }) => {
        dialog.showMessageBoxSync = () => 1;
      })
      .catch(() => {});
    await app.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text());
  });
  const title = async (name) =>
    page.waitForFunction((n) => document.getElementById('name').textContent === n, name);
  const send = async (url) => app.evaluate(({ app }, link) => app.emit('second-instance', {}, [link]), url);
  try {
    await title('赤砂峡谷');
    assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
    assert.equal(page.url(), 'dualgridtiles://app/');
    await send(islands);
    await title('松风群岛');
    const zip = join(dir, 'game.zip');
    await app.evaluate(({ session }, path) => {
      session.defaultSession.once('will-download', (_, item) => {
        item.setSavePath(path);
        item.once('done', (_, state) => {
          globalThis.downloadState = state;
        });
      });
    }, zip);
    await page.click('#export');
    await page.click('[data-output=package]');
    const done = await app.evaluate(async () => {
      for (let i = 0; i < 100 && !globalThis.downloadState; i++) await new Promise((r) => setTimeout(r, 50));
      return globalThis.downloadState;
    });
    assert.equal(done, 'completed');
    assert.deepEqual(await readFile(zip), await readFile('examples/islands.zip'));
    await page.click('#rename');
    await page.fill('#projectName', '桌面版地图');
    await page.click('#confirm');
    await title('桌面版地图 *');
    await send(desert);
    await page.locator('#dialog[open]').waitFor();
    await page.click('#cancel');
    await title('桌面版地图 *');
    await app.evaluate(({ dialog }) => {
      dialog.showSaveDialog = async () => ({ canceled: true });
    });
    await page.click('#save');
    await title('桌面版地图 *');
    const file = join(dir, 'project.json');
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    }, file);
    await page.click('#save');
    await title('桌面版地图');
    assert.equal(JSON.parse(await readFile(file, 'utf8')).name, '桌面版地图');
    await page.locator('#jsonFile').setInputFiles('examples/desert.json');
    await title('赤砂峡谷');
    if (process.env.DUALGRID_SCREENSHOT) await page.screenshot({ path: process.env.DUALGRID_SCREENSHOT });
    assert.deepEqual(errors, []);
  } catch (e) {
    console.error(
      errors,
      page.url().slice(0, 55),
      await page.locator('#toast').textContent(),
      await page.locator('#name').textContent(),
    );
    throw e;
  }
});
