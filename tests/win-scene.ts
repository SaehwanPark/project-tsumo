import { chooseCpuAction } from '../src/cpu/cpu';
import { createMatch, createPrng, observeMatch, stepMatch, type MatchConfig } from '../src/engine';

// 정산 직전의 합법 입력 하나만 남겨 실제 저장·재개 경로를 시험한다.
export function winScene(seed: number, round = 0, config: MatchConfig = { seed, mode: 'east' }) {
  let state = createMatch(config);
  let cpuPrng = createPrng(seed);
  for (let step = 0; step < 1600; step++) {
    for (const seat of [0, 1, 2, 3] as const) {
      const obs = observeMatch(state, seat);
      if (!obs.legalActions.length) continue;
      const { action, nextPrng } = chooseCpuAction(obs, cpuPrng, { level: 'standard' });
      const result = stepMatch(state, seat, action);
      if (!result.ok) throw new Error(result.reason);
      if (result.state.phase.type === 'round_result' && state.handIndex === round) {
        return {
          before: state, after: result.state, seat, action,
          record: { config: state.config, cpuPrng, actionLog: state.actionLog },
        };
      }
      state = result.state;
      cpuPrng = nextPrng;
      break;
    }
  }
  throw new Error(`정산을 찾지 못했습니다. ${seed} / ${round}`);
}
