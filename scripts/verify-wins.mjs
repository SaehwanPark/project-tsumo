import assert from 'node:assert/strict';
import { tsImport } from 'tsx/esm/api';

const { winScene } = await tsImport('../tests/win-scene.ts', import.meta.url);
const { fixture, roster } = await tsImport('../src/league/league.ts', import.meta.url);
const key = 'project-tsumo:active-match:v1';

export async function verifyWins(page) {
  const button = name => page.getByRole('button', { name, exact: true });
  const settlement = page.getByLabel('국 정산 결과');
  const screenshot = async name => {
    if (process.env.WIN_SCREENSHOTS) await page.screenshot({
      path: process.env.WIN_SCREENSHOTS + '/' + name + '.jpg', quality: 93,
    });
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
  await page.setViewportSize({ width: 390, height: 844 });
  const runs = settlement.locator('button').filter({ hasText: '삼색동순' });
  await runs.press('Enter');
  assert.equal(await runs.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.completed-hand .marked').count(), 9);
  assert.equal(await page.locator('.matched-runs > div').count(), 3);
  assert.ok(await runs.evaluate(node => node === document.activeElement));
  await screenshot('sanshoku');
  await button('정산 듣기').click();
  await page.locator('.score-items .speaking').filter({ hasText: '리치' }).waitFor();
  await page.locator('.score-items .speaking').filter({ hasText: '삼색동순' }).waitFor();
  await runs.click();
  await button('정산 듣기').waitFor();
  await button('설명 듣기').click();
  await page.locator('.score-items .speaking').waitFor();
  await button('읽기 중단').click();
  assert.equal(await page.locator('.speaking').count(), 0);
  await button('정산 듣기').click();
  await page.locator('.winner header.speaking').waitFor();
  await button('다음 국').click();
  await settlement.waitFor({ state: 'hidden' });

  const double = winScene(184);
  await resume({ ...double.record, actionLog: double.after.actionLog });
  const cards = settlement.locator('.winner');
  assert.deepEqual(await cards.evaluateAll(nodes => nodes.map(n => n.dataset.grade)), ['regular', 'haneman']);
  await cards.last().getByRole('button', { name: /치또이츠/ }).tap();
  assert.equal(await cards.last().locator('.marked-group').count(), 7);
  assert.equal(await cards.first().locator('.condition').count(), 1);
  await cards.last().getByRole('button', { name: /적도라/ }).tap();
  assert.equal(await cards.last().locator('.marked').count(), 1);
  assert.ok(await cards.last().locator('.marked img').evaluate(node => node.src.includes('-Dora.svg')));
  assert.ok(await cards.last().locator('.reason').evaluate(el =>
    el.getBoundingClientRect().bottom <= document.querySelector('.settlement footer').getBoundingClientRect().top));
  await screenshot('double-guide');

  const characters = ['c02_nodoka', 'c20_kuro', 'c01_saki', 'c37_awai'];
  for (const [seed, grade, voice] of [
    [37, 'baiman', 'F1'], [38, 'haneman', 'F2'], [504, 'sanbaiman', 'F1'], [383, 'yakuman', 'F1'],
  ]) {
    const scene = winScene(seed, 0, { seed, characters, mode: 'east', abilityEnabled: true });
    await resume(scene.record);
    await page.locator('.revealed-tiles').waitFor();
    assert.deepEqual(await voices(), [voice + '-' + scene.after.phase.result.kind + '.wav']);
    if (seed !== 383) await page.locator('.skip-reveal').tap();
    await settlement.waitFor();
    assert.equal(await cards.first().getAttribute('data-grade'), grade);
    assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).actionLog, key), scene.after.actionLog);
    await screenshot('ability-' + grade);
  }
  const yakuman = winScene(266, 5);
  await page.setViewportSize({ width: 320, height: 568 });
  await resume(yakuman.record);
  await settlement.locator('.grade-banner').filter({ hasText: '국사무쌍' }).waitFor({ timeout: 6500 });
  assert.equal(await settlement.locator('.completed-hand .marked').count(), 14);
  assert.equal(await settlement.locator('.completed-hand > div').count(), 13);
  await settlement.locator('.grade-banner').evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(a => a.finished)));
  await screenshot('kokushi');

  const league = { player: 'collector', entrants: roster, history: [], mode: 'east', seed: 15 };
  const config = fixture(league);
  const ranked = winScene(config.seed, 0, config);
  await page.evaluate(({ league, record }) => {
    localStorage.setItem('project-tsumo:league:v1', JSON.stringify(league));
    localStorage.setItem('project-tsumo:league:v1:active', JSON.stringify(record));
  }, { league, record: ranked.record });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.reload();
  await button('1회차 이어하기').click();
  await page.locator('.revealed-tiles').waitFor();
  assert.deepEqual(await voices(), ['F4-tsumo.wav']);
  await settlement.waitFor();
  assert.equal(await cards.first().getAttribute('data-grade'), 'mangan');
  await screenshot('ranked');
  await page.evaluate(() => {
    localStorage.removeItem('project-tsumo:league:v1:active');
    localStorage.removeItem('project-tsumo:league:v1');
  });
  await resume(winScene(101).record);
  await button('대국 설정').click();
  await button('정산 자동 읽기').click();
  await page.keyboard.press('Escape');
  await button('론!').click();
  await settlement.locator('.speaking').first().waitFor();
  await page.keyboard.press('Escape');
  await button('정산 듣기').waitFor();
  await page.route('**/voices/explanations.mp3', route => route.fulfill({ body: 'invalid' }));
  await button('설명 듣기').click();
  await settlement.locator('.audio-error').waitFor();
  await button('다음 국').click();
  await page.unroute('**/voices/explanations.mp3');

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
  await settlement.waitFor();
  await settlement.getByRole('button', { name: /탕야오/ }).tap();
  assert.equal(await settlement.locator('.marked').count(), 14);
  assert.equal(await settlement.locator('.marked-group').count(), 5);
  assert.equal(await settlement.locator('.marked .tile').first().evaluate(el => getComputedStyle(el).transform), 'none');
  assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).actionLog, key), winScene(105).after.actionLog);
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
