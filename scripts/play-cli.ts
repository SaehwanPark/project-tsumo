import { createInterface } from 'node:readline';
import { chooseCpuAction } from '../src/cpu/cpu';
import {
  createPlaySession,
  createPrng,
  listPlayableCharacters,
  resumePlaySession,
  type MatchConfig,
  type PlayerAction,
  type SeatIndex,
} from '../src/engine';
import { parseSavedMatch } from '../src/storage/match-storage';

interface CliCommand {
  readonly cmd: 'new' | 'observe' | 'act' | 'step_cpu' | 'save' | 'load' | 'characters';
  readonly seat?: SeatIndex;
  readonly action?: PlayerAction;
  readonly config?: MatchConfig;
  readonly save?: unknown;
}

function writeJsonLine(payload: unknown): void {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

function isSeatIndex(value: unknown): value is SeatIndex {
  return value === 0 || value === 1 || value === 2 || value === 3;
}

async function main(): Promise<void> {
  let session = createPlaySession({
    seed: 20261214,
    mode: 'east',
    abilityEnabled: true,
    characters: ['c44_komaki', 'c46_haru', 'c47_hatsumi', 'c48_kasumi'],
  });
  let cpuPrng = createPrng(20261214);

  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    let cmd: CliCommand;
    try {
      cmd = JSON.parse(trimmed) as CliCommand;
    } catch {
      writeJsonLine({ ok: false, reason: '유효한 JSON 입력이 아닙니다.' });
      continue;
    }

    if (cmd.cmd === 'characters') {
      writeJsonLine({ ok: true, characters: listPlayableCharacters() });
      continue;
    }

    if (cmd.cmd === 'new') {
      if (!cmd.config) {
        writeJsonLine({ ok: false, reason: 'config가 필요합니다.' });
        continue;
      }
      try {
        session = createPlaySession(cmd.config);
        cpuPrng = createPrng((cmd.config.seed ^ 0x517cc1b7) >>> 0);
        writeJsonLine({ ok: true, observation: session.getObservation(0) });
      } catch (err) {
        writeJsonLine({
          ok: false,
          reason: err instanceof Error ? err.message : '대국 생성 실패',
        });
      }
      continue;
    }

    if (cmd.cmd === 'observe') {
      const seat = isSeatIndex(cmd.seat) ? cmd.seat : 0;
      writeJsonLine({ ok: true, observation: session.getObservation(seat) });
      continue;
    }

    if (cmd.cmd === 'act') {
      const seat = isSeatIndex(cmd.seat) ? cmd.seat : 0;
      if (!cmd.action) {
        writeJsonLine({ ok: false, reason: 'action이 필요합니다.' });
        continue;
      }
      const res = session.submitAction(seat, cmd.action);
      writeJsonLine(res);
      continue;
    }

    if (cmd.cmd === 'step_cpu') {
      let acted = false;
      for (let i = 0; i < 4; i += 1) {
        const s = i as SeatIndex;
        const obs = session.getObservation(s);
        if (obs.legalActions.length > 0) {
          const picked = chooseCpuAction(obs, cpuPrng, { level: 'standard' });
          cpuPrng = picked.nextPrng;
          const res = session.submitAction(s, picked.action);
          writeJsonLine({ ...res, seat: s, action: picked.action });
          acted = true;
          break;
        }
      }
      if (!acted) {
        writeJsonLine({ ok: false, reason: '행동 가능한 좌석이 없습니다.' });
      }
      continue;
    }

    if (cmd.cmd === 'save') {
      writeJsonLine({ ok: true, save: session.exportSave(cpuPrng) });
      continue;
    }

    if (cmd.cmd === 'load') {
      const parsed = parseSavedMatch(cmd.save);
      if (!parsed) {
        writeJsonLine({ ok: false, reason: '저장 데이터 형식이 올바르지 않습니다.' });
        continue;
      }
      const resumed = resumePlaySession(parsed);
      if (!resumed.ok) {
        writeJsonLine(resumed);
        continue;
      }
      session = resumed.session;
      cpuPrng = parsed.cpuPrng;
      writeJsonLine({ ok: true, observation: session.getObservation(0) });
      continue;
    }

    writeJsonLine({ ok: false, reason: `알 수 없는 명령 '${String(cmd.cmd)}'` });
  }
}

void main();
