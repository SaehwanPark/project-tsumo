import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { verifyWins } from './verify-wins.mjs';
import { chromium } from 'playwright-core';

const MAC_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CHROME_PATH = process.env.CHROME_PATH ?? (existsSync(MAC_CHROME) ? MAC_CHROME : undefined);
const PORT = 4173;
const URL = `http://localhost:${PORT}`;

function startPreviewServer() {
  const proc = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Preview server timeout')), 10000);
    proc.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      if (text.includes(String(PORT))) {
        clearTimeout(timeout);
        resolve(proc);
      }
    });
    proc.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      if (text.includes('Error')) {
        clearTimeout(timeout);
        reject(new Error(text));
      }
    });
  });
}

// 실제 CPU 대국에서 재개 가능한 선택 지점을 얻어 두 시점에 같은 패보를 사용한다.
async function matchScenes(config) {
  const { tsImport } = await import('tsx/esm/api');
  const { createMatch, observeMatch, stepMatch, createPrng } = await tsImport('../src/engine/index.ts', import.meta.url);
  const { chooseCpuAction } = await tsImport('../src/cpu/cpu.ts', import.meta.url);
  const scenes = {};
  for (const seed of config ? [config.seed] : [100, 101]) {
    let state = createMatch(config ?? { seed, mode: 'east' });
    let cpuPrng = createPrng(seed);
    for (let step = 0; step < 1500 && state.phase.type !== 'match_result'; step++) {
      const record = { config: state.config, cpuPrng, actionLog: state.actionLog };

      if (state.phase.type === 'round_result') {
        if (state.phase.result.matchEnds) scenes.final = record;
        else scenes.result ??= record;
      }
      for (const seat of [0, 1, 2, 3]) {
        const obs = observeMatch(state, seat);
        if (seat === 0 && obs.furiten.isFuriten) scenes.furiten ??= record;
        if (!obs.legalActions.length) continue;
        if (seat === 0) {
          if (obs.legalActions.filter((a) => a.type === 'chi').length >= 2) scenes.chi ??= record;
          if (obs.legalActions.some((a) => a.type === 'discard' && a.riichi)) scenes.riichi ??= record;
        }
        const { action, nextPrng } = chooseCpuAction(obs, cpuPrng, { level: 'standard' });
        const result = stepMatch(state, seat, action);
        if (!result.ok) throw new Error(result.reason);
        state = result.state;
        cpuPrng = nextPrng;
        break;
      }
    }
    if (scenes.chi && scenes.riichi && scenes.final && scenes.furiten) break;
  }
  return scenes;
}

async function verifyTable(page) {
  const scenes = await matchScenes();
  const button = (name) => page.getByRole('button', { name, exact: true });
  async function resume(record) {
    if (!record) throw new Error('검증에 필요한 대국 장면이 없습니다.');
    await page.evaluate((saved) => {
      localStorage.setItem('project-tsumo:active-match:v1', JSON.stringify(saved));
    }, record);
    await page.reload();
    await page.getByRole('button', { name: /진행 중인 대국 이어하기/ }).click();
  }

  // 첫 타패를 하가가 치한 경우 재개해도 강과 부로에 중복 표시되지 않아야 한다.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.clock.setFixedTime(new Date(1800000000100));
  await page.reload();
  await button('대국 시작').click();
  const drawn = page.locator('.hand-row .tile-drawn');
  const label = await drawn.getAttribute('aria-label');
  await drawn.click();
  const called = page.locator('.opp-right .meld-sideways-slot .tile');
  await called.waitFor();
  await page.reload();
  await page.getByRole('button', { name: /진행 중인 대국 이어하기/ }).click();
  if (await called.getAttribute('aria-label') !== label || await page.locator('.side-bottom .river .tile').count()) {
    throw new Error('재개 후 치한 패 위치가 맞지 않습니다.');
  }

  await resume(scenes.chi);
  for (const view of ['입체 탁', '평면 탁']) {
    await button('대국 설정').click();
    await button(view).click();
    await page.keyboard.press('Escape');
    for (const [width, height] of [[1280, 800], [390, 844], [320, 568], [768, 1024], [1024, 720], [844, 390]]) {
      await page.setViewportSize({ width, height });
      const error = await page.evaluate(() => {
        const tiles = [...document.querySelectorAll('.hand-row .tile')];
        const actions = document.querySelector('.my-area .action-bar').getBoundingClientRect();
        const hand = document.querySelector('.hand-row').getBoundingClientRect();
        if (hand.left < 0 || hand.right > innerWidth || hand.bottom > innerHeight) return '손패 잘림';
        if (new Set(tiles.map((tile) => tile.getBoundingClientRect().bottom)).size !== 1) return '손패 줄바꿈';
        for (const tile of document.querySelectorAll('.river .tile')) {
          const rect = tile.getBoundingClientRect();
          if (rect.bottom > actions.top + 1 && rect.right > actions.left && rect.left < actions.right) {
            return '부로 선택창이 버림패를 가림';
          }
        }
        if (document.querySelectorAll('.call-option-card').length < 2) return '치 조합 누락';
        return null;
      });
      if (error) throw new Error(`${view} ${width}×${height} ${error}`);
    }
  }
  await page.locator('.call-option-card').first().click();
  await page.locator('.hand-row button:enabled').first().waitFor();
  await page.setViewportSize({ width: 1280, height: 800 });
  await resume(scenes.riichi);
  await button('리치 선언').click();
  await page.keyboard.press('ArrowRight');
  await page.locator('.preview-banner').getByText(/대기/).waitFor();
  await page.keyboard.press('Enter');
  await page.locator('.side-bottom .tile-riichi').waitFor();
  await resume(scenes.furiten);
  await page.locator('.status-banner').getByText(/후리텐/).waitFor();
  await resume(scenes.result);
  await button('다음 국').click();
  await page.getByLabel('국 정산 결과').waitFor({ state: 'hidden' });
  await resume(scenes.final);
  await button('최종 결과 보기').click();
  await button('패보 복기').click();
  await button('결말 직전').click();
  await page.locator('.replay .river .tile').first().waitFor();
  await button('이전 수').click();
  await button('다음 수').click();
  if (await page.locator('.replay .revealed-tiles').count()) throw new Error('복기에서 정산 전 손패 공개');
  await button('다음 수').click();
  await page.locator('.replay .hand-row .tile-drawn').waitFor();
  await page.getByLabel('복기할 국').selectOption({ index: 1 });
  await button('결말 직전').click();
  if (await page.locator('.replay .revealed-tiles').count()) throw new Error('복기에서 론 확정 전 손패 공개');
  await button('다음 수').click();
  await page.locator('.replay .revealed-tiles').first().waitFor();
  await button('이전 수').click();
  if (await page.locator('.replay .revealed-tiles').count()) throw new Error('복기에서 공개한 이전 손패가 남음');
  await button('닫기').click();
  await page.getByLabel('최종 순위').waitFor();
}

async function verifyLeague(page) {
  const button = name => page.getByRole('button', { name, exact: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await button('능력전 (사키)').click();
  await page.getByLabel('학교 선택').selectOption('에이스이 여고');
  await button('이와토 카스미').click();
  await page.locator('.picker summary').click();
  await page.getByLabel('CPU 1', { exact: true }).selectOption('c01_saki');
  await button('대국 시작').click();
  await page.getByLabel('내 손패').waitFor();
  await button('나가기').click();
  const normalSave = () => page.evaluate(() => localStorage.getItem('project-tsumo:active-match:v1'));
  const original = await normalSave();
  await button('이와토 카스미 · 랭크 시작').click();
  await page.locator('.match-mode').filter({ hasText: '장기 랭크' }).waitFor();
  const active = 'project-tsumo:league:v1:active';
  const readActive = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), active);
  const record = await readActive();
  await page.locator('.hand-row .tile-drawn').click();
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).actionLog.length > 0, active);
  await page.reload();
  await button('1회차 이어하기').click();
  await page.getByLabel('내 손패').waitFor();
  const resumed = await readActive();
  if (!resumed.actionLog.length || resumed.config.seed !== record.config.seed) throw new Error('랭크 재개 실패');
  const scenes = await matchScenes(record.config);
  await button('나가기').click();
  await page.evaluate(([key, final]) => localStorage.setItem(key, JSON.stringify(final)), [active, scenes.final]);
  await page.reload();
  await button('1회차 이어하기').click();
  await button('최종 결과 보기').click();
  await page.getByText(/CPU 대국 진행 중/).waitFor();
  await page.reload();
  await button('2회차 이어하기').waitFor({ timeout: 90000 });
  const rankCount = await page.locator('.league summary').filter({ hasText: '리그 순위 · ' }).textContent();
  const match = rankCount?.match(/(\d+)명/);
  const expectedCount = Number(match?.[1] ?? 0);
  const expectedTables = Math.floor(expectedCount / 4);
  if (expectedCount < 48) throw new Error('랭크 인원 오류: ' + rankCount);
  await page.getByText(`리그 순위 · ${expectedCount}명`).click();
  await page.getByText(`경기 기록 · 총 ${expectedTables}탁`).click();
  await page.getByLabel('내 경기만 보기').uncheck();
  if (await page.locator('.league article').count() !== expectedTables ||
      await page.locator('.league tbody tr').count() !== expectedCount ||
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) {
    throw new Error('랭크 기록 또는 모바일 너비 오류');
  }
  page.once('dialog', dialog => dialog.dismiss());
  await button('랭크 종료').press('Enter');
  await button('2회차 이어하기').click();
  await page.getByLabel('내 손패').waitFor();
  const next = await readActive();
  if (next.config.seed === record.config.seed || next.config.characters[0] !== 'c48_kasumi') throw new Error('다음 회차 오류');
  await button('나가기').click();
  page.once('dialog', dialog => dialog.accept());
  await button('랭크 종료').click();
  await button('랭크 캐릭터 선택').waitFor();
  await page.reload();
  if (await readActive() || !original || await normalSave() !== original) throw new Error('랭크 종료 저장 범위 오류');
  await button('능력전 (사키)').click();
  await page.getByLabel('학교 선택').selectOption('키요스미 고교');
  await button('미야나가 사키').click();
  await button('반장전').click();
  await button('미야나가 사키 · 랭크 시작').click();
  await page.getByLabel('내 손패').waitFor();
  const fresh = await readActive();
  if (fresh.config.characters[0] !== 'c01_saki' || fresh.config.mode !== 'hanchan') throw new Error('새 랭크 설정 오류');
  await button('나가기').click();
  await button('1회차 이어하기').waitFor();
  await page.getByText('경기 기록 · 총 0탁').waitFor();

  // 최종 순위에서 CPU 정산 도중 종료해도 뒤늦게 기록이 되살아나지 않는다.
  const newScenes = await matchScenes(fresh.config);
  await page.evaluate(([key, final]) => localStorage.setItem(key, JSON.stringify(final)), [active, newScenes.final]);
  await page.reload();
  await button('1회차 이어하기').click();
  await button('최종 결과 보기').click();
  await page.getByText(/CPU 대국 진행 중/).waitFor();
  page.once('dialog', dialog => dialog.accept());
  await button('랭크 종료').click();
  await button('랭크 캐릭터 선택').waitFor();
  await page.reload();
  await button('랭크 캐릭터 선택').waitFor();
  if (await normalSave() !== original) throw new Error('최종 순위에서 종료 시 일반 대국 저장 변경');
}

async function run() {
  const server = await startPreviewServer();
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    // 첫 타패가 상대 부로로 옮겨가지 않는 배패로 재개 전후의 강을 비교한다.
    await page.clock.setFixedTime(new Date(1800000000101));
    page.setDefaultTimeout(10000);
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: '프로젝트: 쯔모' }).waitFor();

    // 1. Start East match via mouse
    await page.getByRole('button', { name: '대국 시작' }).click();
    await page.getByLabel('내 손패').waitFor();
    await page.locator('.mahjong-board').waitFor();
    const wallCount = await page.locator('.wall-stack').count();
    if (wallCount !== 42) {
      throw new Error(`첫 패산은 42묶음이어야 합니다. 실제 ${wallCount}`);
    }

    const initialHandButtons = page.locator('[aria-label="내 손패"] button');
    const handCount = await initialHandButtons.count();
    if (handCount !== 14) {
      throw new Error(`예상 손패 14장, 실제 ${handCount}장`);
    }

    // 2. Speed up CPU
    await page.getByRole('button', { name: '대국 설정' }).click();
    await page.getByLabel('CPU 속도').selectOption('80');
    await page.keyboard.press('Escape');

    const autoWin = page.getByRole('button', { name: '자동 화료' });
    await autoWin.click();
    if (await autoWin.getAttribute('aria-pressed') !== 'true') throw new Error('자동 화료 전환 실패');
    await autoWin.click();

    // 3. Verify hover preview & beginner guide bar
    await initialHandButtons.last().hover();
    await page.locator('[aria-label="버림패 도움말"]').waitFor();

    // 4. One-click mouse discard (single click immediately discards)
    await initialHandButtons.last().click();

    // Wait for CPU turns to cycle back to human (either discard or call_response or round_result)
    await page.waitForFunction(() => {
      const myDiscardCount = document.querySelectorAll('[aria-label="내 버림패"] .tile').length;
      return myDiscardCount >= 1;
    });

    // 4b. Open and close beginner rule guide modal
    await page.getByRole('button', { name: '역·규칙 도움말' }).click();
    await page.getByRole('heading', { name: /초보자 마작 가이드/ }).waitFor();
    await page.getByRole('button', { name: '닫기' }).click();

    // 4. Reload and verify Resume button appears & works
    await page.reload({ waitUntil: 'networkidle' });
    const resumeBtn = page.getByRole('button', { name: /진행 중인 대국 이어하기/ });
    await resumeBtn.waitFor();
    await resumeBtn.click();
    await page.getByLabel('내 손패').waitFor();
    const resumedDiscards = await page.locator('[aria-label="내 버림패"] .tile').count();
    if (resumedDiscards < 1) {
      throw new Error('재개 후 내 버림패가 복원되지 않았습니다.');
    }

    // 5. Keyboard navigation check when it's human's turn
    await page.waitForTimeout(600);
    const passBtn = page.getByRole('button', { name: '넘기기' });
    if (await passBtn.isVisible()) {
      await passBtn.click();
      await page.waitForTimeout(400);
    }
    const activeTurn = await page.locator('.my-area.turn-active').count();
    if (activeTurn > 0) {
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Enter');
    }

    // 6. Test Ability Mode (능력전 + 이와토 카스미 + 만수 선언)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('button', { name: '나가기' }).click();
    await page.getByRole('button', { name: '능력전 (사키)' }).click();
    await page.getByLabel('학교 선택').selectOption('에이스이 여고');
    await page.getByRole('button', { name: '이와토 카스미' }).click();
    await page.getByRole('button', { name: '대국 시작' }).click();
    await page.getByLabel('내 손패').waitFor();
    const declareManBtn = page.getByRole('button', { name: '만수 선언' });
    await declareManBtn.waitFor();
    await declareManBtn.click();
    await page.getByText(/이와토 카스미 · 만수/).waitFor();

    // 7. Check mobile viewport (390x844) for horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const hasOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth + 2;
    });
    if (hasOverflow) {
      throw new Error('모바일 뷰포트(390px)에서 가로 스크롤 오버플로우가 발생했습니다.');
    }

    await page.getByRole('button', { name: '나가기' }).click();
    const button = name => page.getByRole('button', { name, exact: true });
    await button('능력전 (사키)').click();
    await page.getByLabel('학교 선택').selectOption('아치가 여학원');
    await button('마츠미 쿠로').press('Enter');
    await page.locator('.picker summary').click();
    await page.getByLabel('CPU 1', { exact: true }).selectOption('c04_hisa');
    if (await page.locator('.picker label select').first().locator('option').count() !== 58 ||
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) {
      throw new Error('사키 학교별 명단 또는 모바일 너비 오류');
    }
    await page.getByLabel('학교 선택').selectOption('에이스이 여고');
    if (await page.locator('.character-list button').count() !== 5) throw new Error('에이스이 여고 편성 오류');
    await page.getByLabel('학교 선택').selectOption('미야모리 여고');
    if (await page.locator('.character-list button').count() !== 5) throw new Error('미야모리 여고 편성 오류');
    await page.getByLabel('학교 선택').selectOption('린카이 여고');
    if (await page.locator('.character-list button').count() !== 5) throw new Error('린카이 여고 편성 오류');
    await page.getByLabel('학교 선택').selectOption('아치가 여학원');
    await button('마츠미 쿠로').click();
    await page.getByLabel('CPU 1', { exact: true }).selectOption('c04_hisa');
    await button('능력전 (사키)').click();
    await button('대국 시작').click();
    await page.locator('.match-mode').filter({ hasText: '능력전 (사키)' }).waitFor();
    await page.reload();
    await page.getByRole('button', { name: /진행 중인 대국 이어하기/ }).click();
    await page.getByLabel('내 손패').waitFor();
    const team = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('project-tsumo:active-match:v1')).config.characters);
    if (team[0] !== 'c20_kuro' || team[1] !== 'c04_hisa' || !team.every(id => /^c\d\d_/.test(id))) {
      throw new Error('사키 편성 복원 오류');
    }

    await verifyTable(page);
    await verifyLeague(page);
    const touch = await browser.newPage({ hasTouch: true });
    touch.setDefaultTimeout(10000);
    touch.on('pageerror', err => errors.push(err.message));
    touch.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    await touch.goto(URL);
    await verifyWins(touch);

    if (errors.length > 0) {
      throw new Error(`브라우저 콘솔/페이지 오류 발생: ${errors.join(' | ')}`);
    }

    console.log('Playwright 브라우저 검증 통과: 데스크톱/모바일, 마우스/키보드, 입체·평면 탁, 치·리치·후리텐, 정산·복기, 중단·재개, 능력전, 장기 랭크, 플레이어 선언·더블론·정산 음성 순서, 유국 손패 공개');
  } finally {
    await browser.close();
    server.kill();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
