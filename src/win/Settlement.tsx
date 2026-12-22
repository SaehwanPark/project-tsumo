import { useLayoutEffect, useRef } from 'react';
import { formatSeatName } from '../components/ability-labels';
import { Winner } from './Winner';
import { useNarration } from './useNarration';
import { readingOrder } from './summary';
import { windToLabelKo, type SeatObservation, type WinningHand } from '../engine';

export function Settlement({ obs, onNext, autoRead, animate, winner, nextWinner, inspect, skip }: {
  winner: WinningHand | null;
  nextWinner: (() => void) | undefined;
  inspect: () => void;
  skip: () => void;
  obs: SeatObservation;
  onNext: () => void;
  autoRead: boolean;
  animate: boolean;
}) {
  const { busy, cue, error, stop, play } = useNarration(autoRead ? winner : null, nextWinner);
  const hands = nextWinner && winner ? [winner] : obs.winningHands;
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    modal?.querySelector('h2')?.focus();
    if (winner && !nextWinner && obs.winningHands.length > 1) {
      modal?.querySelector('.winner[data-current="true"]')?.scrollIntoView({ block: 'start' });
    }
    return () => modal?.close();
  }, [winner, nextWinner, obs]);
  const result = obs.roundResult;
  if (!result) return null;
  return (
    <dialog ref={dialog} className="modal-card settlement" data-animate={animate} aria-label={nextWinner ? '화료자 정산' : '국 정산 결과'}
      onCancel={event => { event.preventDefault(); stop(); }}>
      <div className="settlement-scroll">
        <div className="round-caption">
          {windToLabelKo(obs.roundWind)} {obs.roundNumber + 1}국 · {obs.honba}본장 ·{' '}
          {nextWinner ? '첫 번째 화료자' : result.matchEnds ? '대국 종료' : result.dealerContinues ? '친 연장' : '친 교대'}
        </div>
        <h2 tabIndex={-1}>
          {result.kind === 'tsumo' && '쯔모 화료'}
          {result.kind === 'ron' && `${result.winners.length === 2 ? '더블론' : '론 화료'} · ${formatSeatName(obs, result.fromSeat)} 방총`}
          {result.kind === 'exhaustive_draw' && '황패유국'}
          {result.kind === 'abortive_draw' && `도중유국 (${result.reasonLabel})`}
        </h2>
        {hands.map(hand => <Winner key={hand.seat} hand={hand} current={winner === hand}
          obs={obs} cue={cue} stop={stop} play={play} />)}
        {result.kind === 'exhaustive_draw' && (
          <p>텐파이　{result.tenpaiSeats.length ? result.tenpaiSeats.map(s => formatSeatName(obs, s)).join(', ') : '없음'}</p>
        )}
        {!nextWinner && <table className="score-table">
          <thead><tr><th>좌석</th><th>현재 점수</th><th>변동</th></tr></thead>
          <tbody>
            {obs.seats.map(s => {
              const delta = result.scoreDeltas[s.seat];
              return (
                <tr key={s.seat}>
                  <td>{formatSeatName(obs, s.seat)}</td>
                  <td>{s.score.toLocaleString()}점</td>
                  <td className={delta > 0 ? 'gain' : delta < 0 ? 'loss' : ''}>
                    {delta > 0 && '+'}{delta.toLocaleString()}점
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>}
      </div>
      {error && <div role="status" className="audio-error">음성을 재생하지 못했어요. 정산 내역은 그대로 확인할 수 있어요.</div>}
      <footer>
        <button className="btn" onClick={() => { stop(); (nextWinner ? skip : inspect)(); }}>
          {nextWinner ? '전체 정산' : '탁 보기'}
        </button>
        {obs.winningHands.length > 0 && (
          <button className="btn listen" onClick={() => busy ? stop() : play(readingOrder(hands))}>
            {busy ? '읽기 중단' : '정산 듣기'}
          </button>
        )}
        <button className="btn btn-primary" onClick={() => { stop(); (nextWinner ?? onNext)(); }}>
          {nextWinner ? '다음 화료자' : result.matchEnds ? '최종 결과 보기' : '다음 국'}
        </button>
      </footer>
    </dialog>
  );
}
