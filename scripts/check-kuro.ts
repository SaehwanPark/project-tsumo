import {
  createMatch, createPrng, doraFromIndicator, isRedFive, observeMatch, stepMatch,
  tileIdToKind, type CharacterId, type SeatIndex,
} from '../src/engine';
import { chooseCpuAction } from '../src/cpu/cpu';

const seats = [0, 1, 2, 3] as const;

// 배패와 영상패는 제외한다. 표도라와 적5가 겹쳐도 실물 한 장으로 센다.
function sample(seed: number, owner: SeatIndex, opponents: readonly CharacterId[]) {
  const characters: [CharacterId, CharacterId, CharacterId, CharacterId] = ['none', 'none', 'none', 'none'];
  characters[owner] = 'c20_kuro';
  opponents.forEach((id, index) => {
    characters[(owner + index + 1) % 4] = id;
  });
  let state = createMatch({ seed, mode: 'east', abilityEnabled: true, characters });
  let rng = createPrng(seed);
  let draws = 0;
  let hits = 0;
  for (let i = 0; i < 150; i++) {
    if (state.phase.type === 'round_result') return hits;
    for (const seat of seats) {
      const obs = observeMatch(state, seat);
      if (!obs.legalActions.length) continue;
      if (seat === owner && state.phase.type === 'discard' && !state.phase.isRinshan && obs.drawnTileId !== null) {
        const tile = obs.drawnTileId;
        if (isRedFive(tile) || obs.doraIndicators.map(doraFromIndicator).includes(tileIdToKind(tile))) hits++;
        draws++;
        if (draws === 6) return hits;
      }
      const { action, nextPrng } = chooseCpuAction(obs, rng, { level: 'standard' });
      const result = stepMatch(state, seat, action);
      if (!result.ok) throw Error(result.reason);
      state = result.state;
      rng = nextPrng;
      break;
    }
  }
  throw Error('첫 국 진행 한도 초과');
}

for (const opponents of [[], ['c19_yuu', 'c24_toki', 'c03_yuki']]) {
  const counts: number[] = [];
  for (let seed = 1; seed <= 32; seed++) {
    for (const seat of seats) counts.push(sample(seed, seat, opponents));
  }
  console.log(opponents.length ? '사키 기본 CPU' : '무능력 CPU', {
    국수: counts.length,
    평균: counts.reduce((a, b) => a + b, 0) / counts.length,
    두장이상: counts.filter(x => x >= 2).length,
    영장: counts.filter(x => x === 0).length,
  });
}
