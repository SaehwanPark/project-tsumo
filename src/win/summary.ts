import type { HandScoreResult, SeatObservation, WinningHand, YakuId } from '../engine';
import type { Bonus, ItemId } from './guide';

export interface ScoreItem {
  readonly id: ItemId;
  readonly name: string;
  readonly value: string;
  readonly bonus: boolean;
}

const bonuses: readonly [Bonus, string][] = [
  ['dora', '도라'], ['redDora', '적도라'], ['uraDora', '우라도라'],
];

function orderedYaku(score: HandScoreResult) {
  // 표시와 낭독만 ‘핑후, 탕야오’ 순서로 맞추고 채점 결과는 그대로 둔다.
  const index = score.yaku.findIndex(y => y.id === 'pinfu');
  const pinfu = score.yaku[index];
  const tanyao = score.yaku[index - 1];
  if (!pinfu || tanyao?.id !== 'tanyao') return score.yaku;
  return [...score.yaku.slice(0, index - 1), pinfu, tanyao, ...score.yaku.slice(index + 1)];
}

export function scoreItems(score: HandScoreResult): ScoreItem[] {
  return [
    ...orderedYaku(score).map(({ id, name, han, yakuman }) => ({
      id, name, bonus: false,
      value: yakuman > 1 ? `${yakuman}배 역만` : yakuman === 1 ? '역만' : `${han}판`,
    })),
    ...bonuses.filter(([key]) => score[key] > 0).map(([id, name]) =>
      ({ id, name, value: `${score[id]}판`, bonus: true })),
  ];
}

export function signedPoints(points: number) {
  return `${points > 0 ? '+' : ''}${points.toLocaleString('ko-KR')}점`;
}

function payment(label: string, amount: number, signed = false) {
  return {
    label,
    value: signed ? signedPoints(amount) : `${amount.toLocaleString('ko-KR')}점`,
  };
}

export function paymentLines(hand: WinningHand, obs: SeatObservation) {
  const { payments } = hand.score;
  const lines = [];
  if (payments.ron !== null) {
    lines.push(payment('론 금액', payments.ron));
  } else if (hand.paoSeat !== null) {
    lines.push(payment('책임지불', payments.totalFromLosers));
  } else if (payments.tsumoNonDealer !== null) {
    if (payments.tsumoDealer !== null) {
      lines.push(payment('친', payments.tsumoDealer), payment('자 한 명당', payments.tsumoNonDealer));
    } else {
      lines.push(payment('세 명이 각각', payments.tsumoNonDealer));
    }
  }
  // 더블론의 개별 payments.totalWithExtras에는 같은 공탁이 중복돼 있다.
  // 확정된 네 좌석의 증감 합이 탁 밖에서 들어온 공탁이며 선순위만 받는다.
  const first = obs.winningHands[0]?.seat === hand.seat;
  const honba = first ? obs.honba * 300 : 0;
  const sticks = first ? obs.roundResult?.scoreDeltas.reduce((a, b) => a + b, 0) ?? 0 : 0;
  const adjustment = hand.delta - payments.totalFromLosers - honba - sticks;
  if (honba) lines.push(payment('본장', honba));
  if (sticks) lines.push(payment('공탁', sticks));
  if (adjustment) lines.push(payment('지급 조정', adjustment, true));
  lines.push(payment('최종 증감', hand.delta, true));
  return lines;
}

export function scoreWords(score: HandScoreResult) {
  const count = score.yakumanCount ? [] : [`${score.han}판`, `${score.fu}부`];
  return score.limitLabel ? [...count, score.limitLabel] : count;
}

const HAN_DIGITS = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'] as const;

export function hanToReadingKo(han: number): string {
  if (!Number.isInteger(han) || han <= 0) return `${han}판`;
  if (han < 10) return `${HAN_DIGITS[han]} 판`;
  if (han < 100) {
    const tens = Math.floor(han / 10);
    const ones = han % 10;
    return `${tens === 1 ? '' : HAN_DIGITS[tens]}십${HAN_DIGITS[ones]} 판`;
  }
  return `${han}판`;
}

export interface SpokenCue {
  readonly seat: WinningHand['seat'];
  readonly target: YakuId | 'total';
  readonly word: string;
  readonly spokenText?: string;
  readonly explanation?: false;
}

export type Cue = SpokenCue | {
  readonly seat: WinningHand['seat'];
  readonly target: ItemId;
  readonly explanation: true;
};

export function readingForHand({ seat, score }: WinningHand): SpokenCue[] {
  const cues: SpokenCue[] = orderedYaku(score).map(({ id, name }) => ({
    seat, target: id, word: id === 'menzen_tsumo' ? '멘젠' : name,
  }));
  // 역만(yakumanCount > 0)은 엔진에서 han이 0이므로 판수 대신 등급·배수만 읽는다.
  if (score.yakumanCount === 0 && score.han > 0) {
    cues.push({
      seat,
      target: 'total',
      word: `${score.han}판`,
      spokenText: hanToReadingKo(score.han),
    });
  }
  if (score.limitLabel) cues.push({ seat, target: 'total', word: score.limitLabel });
  return cues;
}

export function readingOrder(hands: readonly WinningHand[]) {
  return hands.flatMap(readingForHand);
}
