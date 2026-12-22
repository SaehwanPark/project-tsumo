import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tsImport } from 'tsx/esm/api';

const { winScene } = await tsImport('../tests/win-scene.ts', import.meta.url);
const { fixture, roster } = await tsImport('../src/league/league.ts', import.meta.url);
const { observeMatch, tileIdToLabel } = await tsImport('../src/engine/index.ts', import.meta.url);
const { readingForHand } = await tsImport('../src/win/summary.ts', import.meta.url);
const { phrasesFor } = await tsImport('../src/audio/narration.ts', import.meta.url);
const narration = JSON.parse(readFileSync(new URL('../src/data/narration.json', import.meta.url), 'utf8'));
const explanations = JSON.parse(readFileSync(new URL('../src/data/explanations.json', import.meta.url), 'utf8'));
const key = 'project-tsumo:active-match:v1';

export async function verifyWins(page) {
  const button = name => page.getByRole('button', { name, exact: true });
  const settlement = page.getByLabel('국 정산 결과');
  const interim = page.getByLabel('화료자 정산');
  const screenshot = async name => {
    if (process.env.WIN_SCREENSHOTS) await page.screenshot({
      path: process.env.WIN_SCREENSHOTS + '/' + name + '.jpg', quality: 93,
    });
  };
  await page.addInitScript(packs => {
    window.silentWords = {};
    window.clips = [];
    window.speech = [];
    window.opened = [];
    window.highlights = [];
    const track = (source, text) => {
      window.speech.push(['start', text]);
      // 재생 완료 콜백이 다음 구간을 시작하기 전에 같은 이벤트를 기록한다.
      const ended = source.onended;
      source.onended = function (event) {
        window.speech.push(['end', text]);
        ended?.call(this, event);
      };
    };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this.src.includes('/voices/')) {
        window.clips.push(this);
        track(this, this.src.split('/').pop());
      }
      return play.call(this);
    };
    // 실제 디코딩과 재생을 거친 음성 구간의 시작과 끝을 기록한다.
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (args.length === 3) {
        for (const [pack, offsets] of Object.entries(packs)) {
          const phrase = Object.keys(offsets).find(k => offsets[k][0] === args[1] && offsets[k][1] === args[2]);
          if (!phrase) continue;
          track(this, phrase);
          if (window.silentWords[pack]) break;
          const data = this.buffer.getChannelData(0);
          const rate = this.buffer.sampleRate;
          window.silentWords[pack] = Object.keys(offsets).filter(key => {
            const [offset, length, ...marks] = offsets[key];
            // 한 호흡 안에서도 각 역과 등급마다 실제 음성이 있어야 한다.
            return [...marks, length].some((mark, i) => {
              const from = Math.floor((offset + (marks[i - 1] ?? 0)) * rate);
              const end = Math.floor((offset + mark) * rate);
              return end > data.length || !data.subarray(from, end).some(v => Math.abs(v) > 0.01);
            });
          });
          break;
        }
      }
      return start.apply(this, args);
    };
    new MutationObserver(records => {
      for (const record of records) {
        if (record.type === 'attributes' && record.target.matches('.winner .speaking')) {
          const item = record.target;
          window.highlights.push(item.matches('.score-total') ? item.textContent : item.firstChild.textContent.trim());
        }
        for (const node of record.addedNodes) {
          if (node instanceof Element && node.matches('.revealed-tiles')) {
            window.opened.push(node.closest('article').className);
          }
        }
      }
    }).observe(document, { childList: true, subtree: true, attributeFilter: ['class'] });
  }, { narration, explanations });
  const voices = () => page.evaluate(() => window.clips.map(clip => clip.src.split('/').pop()));
  async function checkAutomatic(after, tones = []) {
    const obs = observeMatch(after, 0);
    await button('정산 듣기').waitFor({ timeout: 45000 });
    assert.deepEqual(await page.evaluate(() => window.silentWords.narration), []);
    const sequence = obs.winningHands.flatMap((hand, index) => [
      (tones[index] ?? 'F2') + '-' + hand.method + '.wav',
      ...phrasesFor(readingForHand(hand)).filter(phrase => phrase.spokenText === undefined).map(phrase => phrase.key),
    ]);
    assert.deepEqual(await page.evaluate(() => window.speech),
      sequence.flatMap(text => [['start', text], ['end', text]]));
  }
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
    if (seed === 160) {
      await interim.waitFor();
      assert.equal(await interim.locator('.winner').count(), 1);
      assert.equal(await page.locator('.revealed-tiles').count(), 1);
      assert.equal(await revealed.count(), 0);
      assert.deepEqual(await voices(), ['F2-ron.wav']);
      await page.locator('.opp-left .declaration').waitFor({ timeout: 35000 });
      assert.equal(await page.locator('.opp-top .revealed-tiles').count(), 1);
      await screenshot('second-declaration');
    }
    await revealed.waitFor();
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
    assert.equal(await page.locator('.revealed-tiles').count(), expected);
    assert.equal(await settlement.locator('.completed-hand .win-tile').count(), expected);
    await screenshot('settle-' + seed);
    if (seed === 160) {
      await checkAutomatic(after);
      await button('탁 보기').click();
      assert.equal(await page.locator('.revealed-tiles').count(), 2);
      await page.keyboard.press('Space');
      await settlement.waitFor();
      await checkAutomatic(after);
    }
    assert.ok(await settlement.evaluate(el => [...el.querySelectorAll('.settlement-scroll, .winner')].every(node =>
      node.scrollWidth <= node.clientWidth + 1)));
    assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).actionLog, key), after.actionLog);
    await resume({ ...record, actionLog: after.actionLog });
    await settlement.waitFor();
    assert.equal(await page.locator('.revealed-tiles').count(), expected);
    assert.equal(await page.locator('.revealed-tiles > span').first().evaluate(n => n.getAnimations().length), 0);
    assert.deepEqual(await voices(), []);
  }
  const playerRon = winScene(101);
  await resume(playerRon.record);
  await button('론!').click();
  await page.locator('.my-area .declaration').filter({ hasText: '론!' }).waitFor();
  await settlement.waitFor();
  await checkAutomatic(playerRon.after);
  assert.equal(await page.locator('.hand-row .tile-drawn').count(), 1);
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
  assert.deepEqual(await page.evaluate(() => window.silentWords.explanations), []);
  assert.deepEqual(await page.evaluate(() => window.speech.at(-1)), ['start', 'sanshoku_doujun']);
  await button('읽기 중단').click();
  assert.equal(await page.locator('.speaking').count(), 0);
  await button('정산 듣기').click();
  await page.locator('.score-items .speaking').first().waitFor();
  await button('다음 국').click();
  await settlement.waitFor({ state: 'hidden' });

  const playerTsumo = winScene(103, 1);
  await resume(playerTsumo.record);
  await button('쯔모!').click();
  await page.locator('.my-area .declaration').filter({ hasText: '쯔모!' }).waitFor();
  await screenshot('player-tsumo');
  await settlement.waitFor();
  await checkAutomatic(playerTsumo.after);

  const five = winScene(1882);
  await resume(five.record);
  await button('쯔모!').click();
  await settlement.waitFor();
  await checkAutomatic(five.after);
  assert.deepEqual(await page.evaluate(() => window.highlights),
    ['리치', '일발', '멘젠쯔모', '핑후', '탕야오', '5판 20부 만관']);
  await button('정산 듣기').click();
  await button('읽기 중단').waitFor();
  await button('정산 듣기').waitFor();
  assert.deepEqual(await page.evaluate(() => window.speech.slice(-4)), [
    ['start', '리치, 일발, 멘젠, 핑후, 탕야오,'],
    ['end', '리치, 일발, 멘젠, 핑후, 탕야오,'],
    ['start', '만관!'],
    ['end', '만관!'],
  ]);
  assert.deepEqual(phrasesFor(readingForHand(observeMatch(five.after, 0).winningHands[0])).map(p => [p.key, p.spokenText ?? null]), [
    ['리치, 일발, 멘젠, 핑후, 탕야오,', null],
    ['5판', '오 판'],
    ['만관!', null],
  ]);

  // 별도 문장이 없는 여섯 역 조합은 다섯 역을 이어 읽은 뒤 삼색동순과 판수·배만까지 마친다.
  const six = winScene(1015);
  await resume(six.record);
  await button('쯔모!').click();
  await settlement.waitFor();
  await checkAutomatic(six.after);
  assert.deepEqual(await page.evaluate(() => window.speech.filter(([event]) => event === 'start').map(([, name]) => name)),
    ['F2-tsumo.wav', '리치, 일발, 멘젠, 핑후, 탕야오,', '삼색동순,', '배만!']);

  const double = winScene(184);
  await resume(double.record);
  await interim.waitFor();
  assert.equal(await page.locator('.revealed-tiles').count(), 0);
  assert.equal(await page.locator('.hand-row .tile-drawn').count(), 1);
  await settlement.waitFor({ timeout: 32000 });
  await checkAutomatic(double.after);
  assert.equal(await page.locator('.opp-right .revealed-tiles').count(), 1);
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
  const abilityRon = winScene(19, 0, { seed: 19, characters, mode: 'east', abilityEnabled: true });
  await resume(abilityRon.record);
  await button('론!').click();
  await settlement.waitFor();
  await checkAutomatic(abilityRon.after, ['F3']);
  assert.ok(await settlement.locator('td').filter({ hasText: '하라무라 노도카 (나)' }).count() === 1);
  assert.ok(await settlement.locator('td').filter({ hasText: '마츠미 쿠로 (하가)' }).count() === 1);
  assert.ok(await settlement.locator('td').filter({ hasText: '미야나가 사키 (대면)' }).count() === 1);
  assert.ok(await settlement.locator('td').filter({ hasText: '오오호시 아와이 (상가)' }).count() === 1);
  assert.ok((await settlement.locator('h3').first().textContent())?.includes('하라무라 노도카 (나)'));
  assert.equal(await settlement.locator('td').filter({ hasText: /CPU [1-3]/ }).count(), 0);
  const second = winScene(22, 0, { seed: 22, characters, mode: 'east', abilityEnabled: true });
  await resume(second.record);
  await interim.waitFor();
  assert.equal(await page.locator('.hand-row .tile-drawn').count(), 0);
  await page.locator('.my-area .declaration').waitFor({ timeout: 32000 });
  assert.equal(await page.locator('.opp-left .revealed-tiles').count(), 1);
  await settlement.waitFor();
  assert.equal(await page.locator('.hand-row .tile-drawn').count(), 1);
  await checkAutomatic(second.after, ['F2', 'F3']);

  // 읽기 도중 전체 정산을 열면 두 번째 선언과 읽기가 새로 시작되지 않는다.
  await resume(second.record);
  await interim.locator('.speaking').first().waitFor();
  await button('전체 정산').click();
  await settlement.waitFor();
  assert.equal(await settlement.locator('.winner').count(), 2);
  await button('정산 듣기').waitFor();
  assert.deepEqual(await voices(), ['F2-ron.wav']);
  assert.equal(await page.locator('.hand-row .tile-drawn').count(), 1);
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
  assert.equal(await button('정산 자동 읽기').getAttribute('aria-pressed'), 'true');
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
  await button('정산 자동 읽기').click();
  await button('효과음').click();
  await page.keyboard.press('Escape');
  await page.locator('.revealed-tiles').waitFor();
  assert.equal(await page.locator('.revealed-tiles > span').first().evaluate(n => n.getAnimations().length), 0);
  assert.deepEqual(await voices(), []);
  await settlement.waitFor();
  await button('정산 듣기').waitFor();
  assert.deepEqual(await page.evaluate(() => window.speech), []);
  await settlement.getByRole('button', { name: /탕야오/ }).tap();
  assert.equal(await settlement.locator('.marked').count(), 14);
  assert.equal(await settlement.locator('.marked-group').count(), 5);
  assert.equal(await settlement.locator('.marked .tile').first().evaluate(el => getComputedStyle(el).transform), 'none');
  assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).actionLog, key), winScene(105).after.actionLog);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const draw = winScene(100, 2);
  await resume(draw.record);
  await page.locator('.opp-left .revealed-tiles').waitFor();
  assert.deepEqual(await page.evaluate(() => window.opened), ['opp-right', 'opp-top', 'opp-left']);
  for (const hand of observeMatch(draw.after, 0).drawHands) {
    const side = ['', 'right', 'top', 'left'][hand.seat];
    const revealed = page.locator('.opp-' + side + ' .revealed-tiles');
    assert.equal(await revealed.getAttribute('data-pattern'), 'together');
    assert.deepEqual(await revealed.locator('.tile').evaluateAll(tiles => tiles.map(t => t.getAttribute('aria-label'))),
      hand.concealed.map(tileIdToLabel));
    assert.ok(await revealed.locator('span').evaluateAll(nodes => nodes.every(n => getComputedStyle(n).animationDelay === '0s')));
  }
  await settlement.waitFor();
  await button('탁 보기').click();
  await screenshot('draw');
  await page.locator('.skip-reveal').tap();
  assert.equal(await page.locator('.revealed-tiles').count(), 3);
  assert.deepEqual(await page.evaluate(() => window.speech), []);
  await button('다음 국').click();
  await settlement.waitFor({ state: 'hidden' });
  assert.equal(await page.locator('.revealed-tiles').count(), 0);
  await resume({ ...draw.record, actionLog: draw.after.actionLog });
  await settlement.getByText('황패유국').waitFor();
  assert.equal(await page.locator('.revealed-tiles').count(), 3);
  assert.equal(await settlement.locator('.winner').count(), 0);
  assert.deepEqual(await voices(), []);
  await resume({ config: { seed: 895, mode: 'east' }, cpuPrng: { state: 895 }, actionLog: [] });
  await button('구종구패 유국').click();
  await page.locator('.opp-right .revealed-tiles').waitFor();
  await page.keyboard.press('Space');
  await settlement.getByText('도중유국 (구종구패)').waitFor();
  assert.equal(await page.locator('.revealed-tiles').count(), 3);
  assert.deepEqual(await page.evaluate(() => window.speech), []);

  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('재생 차단', 'NotAllowedError'));
  });
  await resume(winScene(109).record);
  await page.locator('.declaration').filter({ hasText: '론!' }).waitFor();
  await settlement.waitFor();
  await page.route('**/voices/narration.mp3', route => route.fulfill({ body: 'invalid' }));
  await resume(second.record);
  await interim.locator('.audio-error').waitFor();
  await settlement.locator('.audio-error').waitFor();
  assert.equal(await settlement.locator('.winner').count(), 2);
  await page.unroute('**/voices/narration.mp3');
}
