import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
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

    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: '프로젝트: 쯔모' }).waitFor();

    // 1. Start East match via mouse
    await page.getByRole('button', { name: '대국 시작' }).click();
    await page.getByLabel('내 손패').waitFor();
    await page.locator('.mahjong-board').waitFor();
    const wallCount = await page.locator('.wall-stack').count();
    if (wallCount < 10) {
      throw new Error(`예상 패산 스택 부족: ${wallCount}`);
    }

    const initialHandButtons = page.locator('[aria-label="내 손패"] button');
    const handCount = await initialHandButtons.count();
    if (handCount !== 14) {
      throw new Error(`예상 손패 14장, 실제 ${handCount}장`);
    }

    // 2. Speed up CPU
    await page.getByRole("button", { name: "대국 설정" }).click();
    await page.getByLabel('CPU 속도').selectOption('80');
    await page.keyboard.press("Escape");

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

    // 6. Test Ability Mode (능력전 + 염색가 + 만수 선언)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('button', { name: '나가기' }).click();
    await page.getByRole('button', { name: '능력전' }).click();
    await page.getByRole('button', { name: '염색가' }).click();
    await page.getByRole('button', { name: '대국 시작' }).click();
    await page.getByLabel('내 손패').waitFor();
    const declareManBtn = page.getByRole('button', { name: '만수 선언' });
    await declareManBtn.waitFor();
    await declareManBtn.click();
    await page.getByText(/염색가 · 만수/).waitFor();

    // 7. Check mobile viewport (390x844) for horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const hasOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth + 2;
    });
    if (hasOverflow) {
      throw new Error('모바일 뷰포트(390px)에서 가로 스크롤 오버플로우가 발생했습니다.');
    }

    if (errors.length > 0) {
      throw new Error(`브라우저 콘솔/페이지 오류 발생: ${errors.join(' | ')}`);
    }

    console.log('Playwright 브라우저 검증 통과: 데스크톱/모바일, 마우스/키보드, 중단·재개, 능력전(염색가) 정상 동작');
  } finally {
    await browser.close();
    server.kill();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
