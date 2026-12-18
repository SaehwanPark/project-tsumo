import type { HandScoreResult, SeatObservation, WinningHand } from '../engine';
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

export function scoreItems(score: HandScoreResult): ScoreItem[] {
  return [
    ...score.yaku.map(({ id, name, han, yakuman }) => ({
      id, name, bonus: false,
      value: yakuman > 1 ? `${yakuman}배 역만` : yakuman === 1 ? '역만' : `${han}판`,
    })),
    ...bonuses.filter(([key]) => score[key] > 0).map(([id, name]) =>
      ({ id, name, value: `${score[id]}판`, bonus: true })),
  ];
}

export function pointWords(points: number) {
  const amount = Math.abs(points);
  const rest = amount % 10000;
  if (amount < 10000 || rest === 0) return [`${amount}점`];
  return [String(amount - rest), `${rest}점`];
}

export function signedPoints(points: number) {
  return `${points > 0 ? '+' : ''}${points.toLocaleString('ko-KR')}점`;
}

function payment(label: string, amount: number, signed = false) {
  const sign = signed && amount !== 0 ? [amount > 0 ? '플러스' : '마이너스'] : [];
  return {
    label,
    value: signed ? signedPoints(amount) : `${amount.toLocaleString('ko-KR')}점`,
    words: [label, ...sign, ...pointWords(amount)],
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

export interface Cue {
  readonly seat: WinningHand['seat'];
  readonly target: ItemId | 'seat' | 'total' | 'payment';
  readonly words: readonly string[];
  readonly explanation?: boolean;
}

export function readingForHand(obs: SeatObservation, hand: WinningHand): Cue[] {
  const { seat, score } = hand;
  return [
    ...scoreItems(score).map(item => ({ seat, target: item.id, words: [item.name, item.value] })),
    { seat, target: 'total', words: scoreWords(score) },
    ...paymentLines(hand, obs).map(({ words }): Cue => ({ seat, target: 'payment', words })),
  ];
}

export function readingOrder(obs: SeatObservation, hands = obs.winningHands): Cue[] {
  return hands.flatMap((hand): Cue[] => {
    const { seat, method } = hand;
    const place = ['나', '하가', '대면', '상가'][seat];
    return [
      { seat, target: 'seat', words: [`${place} ${method === 'ron' ? '론' : '쯔모'}`] },
      ...readingForHand(obs, hand),
    ];
  });
}
