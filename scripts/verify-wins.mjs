import assert from 'node:assert/strict';
import { tsImport } from 'tsx/esm/api';

const { winScene } = await tsImport('../tests/win-scene.ts', import.meta.url);
const key = 'project-tsumo:active-match:v1';

export async function verifyWins(page) {
  const button = name => page.getByRole('button', { name, exact: true });
  const settlement = page.getByLabel('국 정산 결과');
  const screenshot = async name => {
    if (process.env.WIN_SCREENSHOTS) await page.screenshot({ path: process.env.WIN_SCREENSHOTS + '/' + name + '.png' });
  };
  await page.addInitScript(() => {
    window.clips = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this.src.includes('/voices/')) window.clips.push(this);
      return play.call(this);
    };
  });
  const voices = () => page.evaluate(() => window.clips.map(clip => clip.src.split('/').pop()));
  async function resume(record, sample = 0.1) {
    await page.evaluate(([key, data]) => localStorage.setItem(key, JSON.stringify(data)), [key, record]);
    await page.reload();
    await page.evaluate(n => { Math.random = () => n; }, sample);
    await page.getByRole('button', { name: /진행 중인 대국 이어하기/ }).click();
  }
  for (const [seed, round, position, width, height, sample, pattern] of [
    [102, 0, 'right', 1280, 800, .1, 'sweep'],
    [105, 0, 'top', 390, 844, .45, 'together'],
    [110, 0, 'left', 320, 568, .9, 'outward'],
    [231, 0, 'top', 390, 844, .1, 'sweep'],
    [160, 2, 'left', 1280, 800, .9, 'outward'],
  ]) {
    const { record, after } = winScene(seed, round);
    await page.setViewportSize({ width, height });
    await resume(record, sample);
    if (seed === 105 || seed === 160) {
      await button('대국 설정').click();
      await button('평면 탁').click();
      await page.keyboard.press('Escape');
    }
    const melds = page.locator('.opp-' + position + ' .melds-row');
    const before = await melds.count() ? await melds.boundingBox() : null;
    const revealed = page.locator('.opp-' + position + ' .revealed-tiles');
    await page.waitForFunction(() => document.querySelector('.revealed-tiles'));
    if (before) assert.deepEqual(await melds.boundingBox(), before);
    assert.equal(await revealed.getAttribute('data-pattern'), pattern);
    const expected = seed === 160 ? 2 : 1;
    assert.equal(await page.locator('.revealed-tiles').count(), expected);
    assert.deepEqual(await voices(), Array(expected).fill('F2-' + after.phase.result.kind + '.wav'));
    await revealed.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished)));
    await screenshot('reveal-' + seed);
    assert.ok(await page.locator('.revealed-tiles, .declaration').evaluateAll(nodes => nodes.every(node => {
      const rect = node.getBoundingClientRect();
      return rect.top >= 0 && rect.left >= 0 && rect.bottom <= innerHeight && rect.right <= innerWidth;
    })));
    if (seed === 102) await page.keyboard.press('Space');
    if (seed === 110) await page.locator('.skip-reveal').click();
    await settlement.waitFor();
    assert.equal(await settlement.locator('.completed-hand .win-tile').count(), expected);
    await screenshot('settle-' + seed);
    assert.ok(await settlement.evaluate(el => [...el.querySelectorAll('.settlement-scroll, .winner')].every(node =>
      node.scrollWidth <= node.clientWidth + 1)));
    assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).actionLog, key), after.actionLog);
    await resume({ ...record, actionLog: after.actionLog });
    await settlement.waitFor();
    assert.deepEqual(await voices(), []);
  }
  await resume(winScene(101).record);
  await button('론!').click();
  await settlement.waitFor();
  assert.deepEqual(await voices(), []);
  await screenshot('human');
  await resume(winScene(102).record);
  await page.locator('.declaration').waitFor();
  await page.keyboard.press('Space');
  await settlement.waitFor();
  assert.ok(await page.evaluate(() => window.clips.every(c => c.paused)));
  await button('다음 국').click();
  await settlement.waitFor({ state: 'hidden' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await resume(winScene(105).record);
  await button('대국 설정').click();
  await button('선언 음성').click();
  await button('효과음').click();
  await page.keyboard.press('Escape');
  await page.locator('.revealed-tiles').waitFor();
  assert.equal(await page.locator('.revealed-tiles > span').first().evaluate(n => n.getAnimations().length), 0);
  assert.deepEqual(await voices(), []);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('재생 차단', 'NotAllowedError'));
  });
  await resume(winScene(109).record);
  await page.locator('.declaration').filter({ hasText: '론!' }).waitFor();
  await settlement.waitFor();
  const draw = winScene(100);
  await resume({ ...draw.record, actionLog: draw.after.actionLog });
  await settlement.getByText('황패유국').waitFor();
  assert.equal(await settlement.locator('.winner').count(), 0);
  assert.deepEqual(await voices(), []);
}
