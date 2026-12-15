import { chooseCpuAction } from './cpu';
import { createMatch, createPrng, observeMatch, stepMatch, type MatchConfig } from '../engine';

export function playCpuMatch(config: MatchConfig, cpuSeed = config.seed ^ 0x517cc1b7) {
  let state = createMatch(config);
  let random = createPrng(cpuSeed);
  for (let step = 0; step < 10000; step++) {
    if (state.phase.type === 'match_result') return { state, result: state.phase.result };
    let moved = false;
    for (const seat of [0, 1, 2, 3] as const) {
      const actor = observeMatch(state, seat);
      if (!actor.legalActions.length) continue;
      const decision = chooseCpuAction(actor, random, { level: 'standard' });
      const result = stepMatch(state, seat, decision.action);
      if (!result.ok) throw new Error(result.reason);
      state = result.state;
      random = decision.nextPrng;
      moved = true;
      break;
    }
    if (!moved) break;
  }
  throw new Error(`CPU 대국을 완료하지 못했습니다. 시드 ${config.seed}`);
}
