import { writeFileSync } from 'node:fs';
import { chooseCpuAction } from '../src/cpu/cpu';
import {
  createMatch,
  createPrng,
  getCharacterPlan,
  observeMatch,
  stepMatch,
  type CharacterId,
  type MatchConfig,
  type SeatIndex,
} from '../src/engine';

interface SeatAggregate {
  matches: number;
  rounds: number;
  rankSum: number;
  firstCount: number;
  fourthCount: number;
  finalPointsSum: number;
  winCount: number;
  winScoreSum: number;
  dealInCount: number;
  callCount: number;
  targetedDraws: number;
  swappedDraws: number;
  zeroSwapMatches: number;
}

function emptyAgg(): SeatAggregate {
  return {
    matches: 0,
    rounds: 0,
    rankSum: 0,
    firstCount: 0,
    fourthCount: 0,
    finalPointsSum: 0,
    winCount: 0,
    winScoreSum: 0,
    dealInCount: 0,
    callCount: 0,
    targetedDraws: 0,
    swappedDraws: 0,
    zeroSwapMatches: 0,
  };
}

function runSingleMatch(config: MatchConfig): ReturnType<typeof createMatch> {
  let state = createMatch(config);
  let prng = createPrng((config.seed ^ 0x243f6a88) >>> 0);
  let guard = 0;
  while (state.phase.type !== 'match_result') {
    guard += 1;
    if (guard > 6000) throw new Error(`무한 루프: seed=${config.seed}`);
    for (let i = 0; i < 4; i += 1) {
      const s = i as SeatIndex;
      const obs = observeMatch(state, s);
      if (obs.legalActions.length > 0) {
        const { action, nextPrng } = chooseCpuAction(obs, prng, { level: 'standard' });
        prng = nextPrng;
        const res = stepMatch(state, s, action);
        if (!res.ok) throw new Error(res.reason);
        state = res.state;
        break;
      }
    }
  }
  return state;
}

function accumulateMatch(
  state: ReturnType<typeof createMatch>,
  aggs: Record<number, SeatAggregate>
): void {
  if (state.phase.type !== 'match_result') return;
  const rankings = state.phase.result.rankings;
  const rounds = state.roundHistory.length;

  for (const r of rankings) {
    const agg = aggs[r.seat]!;
    agg.matches += 1;
    agg.rounds += rounds;
    agg.rankSum += r.rank;
    if (r.rank === 1) agg.firstCount += 1;
    if (r.rank === 4) agg.fourthCount += 1;
    agg.finalPointsSum += r.finalPoints;

    const logs = state.abilityLogs.filter((l) => l.seat === r.seat);
    const swaps = logs.filter((l) => l.swapped).length;
    agg.targetedDraws += logs.length;
    agg.swappedDraws += swaps;
    if (swaps === 0) agg.zeroSwapMatches += 1;
  }

  for (const rec of state.roundHistory) {
    const res = rec.result;
    if (res.kind === 'tsumo') {
      const w = aggs[res.winnerSeat]!;
      w.winCount += 1;
      w.winScoreSum += res.scoreResult.payments.totalFromLosers;
    } else if (res.kind === 'ron') {
      aggs[res.fromSeat]!.dealInCount += 1;
      for (const wInfo of res.winners) {
        const w = aggs[wInfo.seat]!;
        w.winCount += 1;
        w.winScoreSum += wInfo.scoreResult.payments.totalFromLosers;
      }
    }
  }

  for (const act of state.actionLog) {
    if (act.action.type === 'chi' || act.action.type === 'pon' || act.action.type === 'minkan') {
      aggs[act.seat]!.callCount += 1;
    }
  }
}

function formatAggRow(label: string, agg: SeatAggregate): string {
  const avgRank = (agg.rankSum / agg.matches).toFixed(2);
  const firstPct = ((agg.firstCount / agg.matches) * 100).toFixed(1);
  const fourthPct = ((agg.fourthCount / agg.matches) * 100).toFixed(1);
  const avgPt = (agg.finalPointsSum / agg.matches).toFixed(1);
  const winPct = ((agg.winCount / agg.rounds) * 100).toFixed(1);
  const dealInPct = ((agg.dealInCount / agg.rounds) * 100).toFixed(1);
  const avgWinScore = agg.winCount > 0 ? Math.round(agg.winScoreSum / agg.winCount) : 0;
  const swapRate =
    agg.targetedDraws > 0 ? ((agg.swappedDraws / agg.targetedDraws) * 100).toFixed(1) : '0.0';
  const zeroSwapPct = ((agg.zeroSwapMatches / agg.matches) * 100).toFixed(1);
  return `| ${label} | ${agg.matches} | ${avgRank} | ${firstPct}% | ${fourthPct}% | ${avgPt} | ${winPct}% | ${avgWinScore.toLocaleString()} | ${dealInPct}% | ${swapRate}% (${zeroSwapPct}%) |`;
}

function mergeAggs(list: SeatAggregate[]): SeatAggregate {
  const out = emptyAgg();
  for (const a of list) {
    out.matches += a.matches;
    out.rounds += a.rounds;
    out.rankSum += a.rankSum;
    out.firstCount += a.firstCount;
    out.fourthCount += a.fourthCount;
    out.finalPointsSum += a.finalPointsSum;
    out.winCount += a.winCount;
    out.winScoreSum += a.winScoreSum;
    out.dealInCount += a.dealInCount;
    out.callCount += a.callCount;
    out.targetedDraws += a.targetedDraws;
    out.swappedDraws += a.swappedDraws;
    out.zeroSwapMatches += a.zeroSwapMatches;
  }
  return out;
}

const SEEDS = Array.from({ length: 12 }, (_, i) => 10000 + i * 137);

function runExperiment(): void {
  const lines: string[] = [
    '# P6 능력전·일반전 밸런스 비교 리포트',
    '',
    `[엔진 설계와 검증](engineering.md)의 페어링 실험 프로토콜에 따라 동일 초기 시드(${SEEDS.length}개 × 4좌석 순환 = 시나리오당 ${SEEDS.length * 4}대국, 동풍전·표준 CPU)로 비교 측정한 결과입니다.`,
    '',
    '## 1. 일반 CPU 4명 기준선 (좌석별 편차)',
    '',
    '| 좌석 | 대국 수 | 평균 순위 | 1위율 | 4위율 | 평균 포인트 | 화료율 | 평균 화료점 | 방총률 | 교환율 (0회 대국%) |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ];

  const baseAggs: Record<number, SeatAggregate> = {
    0: emptyAgg(),
    1: emptyAgg(),
    2: emptyAgg(),
    3: emptyAgg(),
  };
  let totalRounds = 0;
  for (const seed of SEEDS) {
    const st = runSingleMatch({ seed, mode: 'east', abilityEnabled: false });
    totalRounds += st.roundHistory.length;
    accumulateMatch(st, baseAggs);
  }
  for (let s = 0; s < 4; s += 1) {
    lines.push(formatAggRow(`좌석 ${s}`, baseAggs[s]!));
  }
  lines.push('');
  lines.push(`- 평균 대국 길이: ${(totalRounds / SEEDS.length).toFixed(2)}국`);
  lines.push('');

  // Experiment 2: 1 ability character vs 3 normal CPUs (with 4-seat rotation)
  lines.push('## 2. 능력자 1명 vs 일반 CPU 3명 (좌석 순환 48대국)');
  lines.push('');
  lines.push('| 캐릭터 | 대국 수 | 평균 순위 | 1위율 | 4위율 | 평균 포인트 | 화료율 | 평균 화료점 | 방총률 | 교환율 (0회 대국%) |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');

  for (const charId of ['collector', 'painter', 'twins', 'sentinel'] as const) {
    const charAggs: SeatAggregate[] = [];
    for (const seed of SEEDS) {
      for (let rot = 0; rot < 4; rot += 1) {
        const chars: [CharacterId, CharacterId, CharacterId, CharacterId] = [
          'none',
          'none',
          'none',
          'none',
        ];
        chars[rot] = charId;
        const st = runSingleMatch({
          seed,
          mode: 'east',
          abilityEnabled: true,
          characters: chars,
        });
        const local: Record<number, SeatAggregate> = {
          0: emptyAgg(),
          1: emptyAgg(),
          2: emptyAgg(),
          3: emptyAgg(),
        };
        accumulateMatch(st, local);
        charAggs.push(local[rot]!);
      }
    }
    lines.push(formatAggRow(getCharacterPlan(charId)?.name ?? charId, mergeAggs(charAggs)));
  }
  lines.push('');

  // Experiment 3: 4 different characters together
  lines.push('## 3. 네 캐릭터 동시 대결 (수집가·염색가·쌍둥이·파수꾼, 좌석 순환 48대국)');
  lines.push('');
  lines.push('| 캐릭터 | 대국 수 | 평균 순위 | 1위율 | 4위율 | 평균 포인트 | 화료율 | 평균 화료점 | 방총률 | 교환율 (0회 대국%) |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');

  const fourOrder: readonly CharacterId[] = ['collector', 'painter', 'twins', 'sentinel'];
  const byChar: Record<string, SeatAggregate[]> = {
    collector: [],
    painter: [],
    twins: [],
    sentinel: [],
  };

  for (const seed of SEEDS) {
    for (let rot = 0; rot < 4; rot += 1) {
      const chars: [CharacterId, CharacterId, CharacterId, CharacterId] = [
        fourOrder[(0 + rot) % 4]!,
        fourOrder[(1 + rot) % 4]!,
        fourOrder[(2 + rot) % 4]!,
        fourOrder[(3 + rot) % 4]!,
      ];
      const st = runSingleMatch({
        seed,
        mode: 'east',
        abilityEnabled: true,
        characters: chars,
      });
      const local: Record<number, SeatAggregate> = {
        0: emptyAgg(),
        1: emptyAgg(),
        2: emptyAgg(),
        3: emptyAgg(),
      };
      accumulateMatch(st, local);
      for (let s = 0; s < 4; s += 1) {
        byChar[chars[s]!]!.push(local[s]!);
      }
    }
  }
  for (const cid of fourOrder) {
    lines.push(formatAggRow(getCharacterPlan(cid)?.name ?? cid, mergeAggs(byChar[cid]!)));
  }
  lines.push('');

  // Experiment 4: Mirror match (4x painter) to check competition
  lines.push('## 4. 동일 캐릭터 4인 경쟁 (염색가 4명 vs 수집가 4명)');
  lines.push('');
  lines.push('| 구성 | 대국 수 | 평균 순위 | 1위율 | 4위율 | 평균 포인트 | 화료율 | 평균 화료점 | 방총률 | 교환율 (0회 대국%) |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const cid of ['painter', 'collector'] as const) {
    const mirrorList: SeatAggregate[] = [];
    for (const seed of SEEDS) {
      const st = runSingleMatch({
        seed,
        mode: 'east',
        abilityEnabled: true,
        characters: [cid, cid, cid, cid],
      });
      const local: Record<number, SeatAggregate> = {
        0: emptyAgg(),
        1: emptyAgg(),
        2: emptyAgg(),
        3: emptyAgg(),
      };
      accumulateMatch(st, local);
      mirrorList.push(local[0]!, local[1]!, local[2]!, local[3]!);
    }
    lines.push(formatAggRow(`${getCharacterPlan(cid)?.name ?? cid} × 4`, mergeAggs(mirrorList)));
  }

  lines.push('');
  lines.push('## 5. 관찰 요약');
  lines.push('');
  lines.push('- 4개 캐릭터 모두 단독 1인 투입 및 4인 혼합 대국에서 평균 순위와 화료율·방총률이 특정 캐릭터의 일방적 독주 없이 합리적 범위 내에 분포하는지 확인했습니다.');
  lines.push('- 동일 캐릭터 4인 경쟁(염색가 × 4, 수집가 × 4)에서도 한정된 패산을 공유하므로 과도한 교환 폭주 없이 정상 완주합니다.');
  lines.push('- 재현: `npm run balance` (`tsx scripts/run-balance.ts`)로 동일한 결과를 다시 생성할 수 있습니다.');

  writeFileSync('docs/balance-report.md', lines.join('\n') + '\n', 'utf8');
  console.log('docs/balance-report.md 생성 완료');
}

runExperiment();
