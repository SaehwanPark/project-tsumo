import { writeFileSync } from 'node:fs';
import { playCpuMatch } from '../src/cpu/headless';
import { getCharacterPlan, type CharacterId, type MatchConfig, type MatchState } from '../src/engine';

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

function runSingleMatch(config: MatchConfig) {
  return playCpuMatch(config, config.seed ^ 0x243f6a88).state;
}

function accumulateMatch(
  state: MatchState,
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

const SEEDS = Array.from({ length: 8 }, (_, i) => 10000 + i * 137);

function runExperiment(): void {
  const lines: string[] = [
    '# 능력전·일반전 밸런스 비교 리포트 (58명 확장)',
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

  const runSoloVsNormals = (charIds: readonly CharacterId[]) => {
    for (const charId of charIds) {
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
  };

  // Experiment 2: New 3-school ability characters vs 3 normal CPUs
  lines.push(`## 2. 신규 3개 학교 능력자 단독 vs 일반 CPU 3명 (좌석 순환 ${SEEDS.length * 4}대국)`);
  lines.push('');
  lines.push('| 캐릭터 | 대국 수 | 평균 순위 | 1위율 | 4위율 | 평균 포인트 | 화료율 | 평균 화료점 | 방총률 | 교환율 (0회 대국%) |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  runSoloVsNormals([
    'c44_komaki', 'c46_haru', 'c47_hatsumi', 'c48_kasumi',
    'c49_shiromi', 'c50_aislinn', 'c52_sae', 'c53_toyone',
    'c56_myeonghwa', 'c57_megan', 'c58_nelly',
  ]);
  lines.push('');

  // Experiment 3: Existing Saki representatives vs 3 normal CPUs (cross-comparison)
  lines.push(`## 3. 기존 사키 대표군 단독 vs 일반 CPU 3명 (교차 비교, 좌석 순환 ${SEEDS.length * 4}대국)`);
  lines.push('');
  lines.push('| 캐릭터 | 대국 수 | 평균 순위 | 1위율 | 4위율 | 평균 포인트 | 화료율 | 평균 화료점 | 방총률 | 교환율 (0회 대국%) |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  runSoloVsNormals(['c19_yuu', 'c20_kuro', 'c02_nodoka', 'c18_shizuno', 'c24_toki']);
  lines.push('');

  // Experiment 4: 3-school aces mixed table
  lines.push(`## 4. 신규 3개 학교 에이스 혼합 대결 (카스미·토요네·네리·사에, 좌석 순환 ${SEEDS.length * 4}대국)`);
  lines.push('');
  lines.push('| 캐릭터 | 대국 수 | 평균 순위 | 1위율 | 4위율 | 평균 포인트 | 화료율 | 평균 화료점 | 방총률 | 교환율 (0회 대국%) |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');

  const fourOrder: readonly CharacterId[] = ['c48_kasumi', 'c53_toyone', 'c58_nelly', 'c52_sae'];
  const byChar: Record<string, SeatAggregate[]> = {
    c48_kasumi: [],
    c53_toyone: [],
    c58_nelly: [],
    c52_sae: [],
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

  lines.push('## 5. 관찰 요약');
  lines.push('');
  lines.push('- 초기 측정에서 에이슬린 위샤트·코세가와 시로미가 과도하게 강해 수치를 조정했습니다(에이슬린: 배패 후보 2, `0.45 × 후보 1`; 시로미: `0.55 × 후보 1`).');
  lines.push('- 조정 후 신규 3개 학교 능력자 전체가 기존 사키 대표군(유우·쿠로·노도카·토키·시즈노) 범위 안에 분포하며, 우스자와 사에는 무능력 탁에서 봉인을 아끼고 에이스 혼합 탁에서 위협 대상을 우선 봉인합니다.');
  lines.push('- 재현: `npm run balance` (`tsx scripts/run-balance.ts`)로 동일한 결과를 다시 생성할 수 있습니다.');

  writeFileSync('docs/balance-report.md', lines.join('\n') + '\n', 'utf8');
  console.log('docs/balance-report.md 생성 완료');
}

runExperiment();
