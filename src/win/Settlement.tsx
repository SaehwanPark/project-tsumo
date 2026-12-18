import { useLayoutEffect, useRef } from 'react';
import { SEAT_NAMES } from '../components/MahjongBoard';
import { TileView } from '../components/TileView';
import { tileIdToLabel, windToLabelKo, type SeatObservation, type WinningHand } from '../engine';

const meldNames = { chi: '치', pon: '퐁', minkan: '명깡', kakan: '가깡', ankan: '안깡' };

function Winner({ hand }: { hand: WinningHand }) {
  const { score, winningTileId, delta } = hand;
  const method = hand.method === 'tsumo' ? '쯔모' : '론';
  const bonuses = [
    { name: '도라', han: score.dora },
    { name: '적도라', han: score.redDora },
    { name: '우라도라', han: score.uraDora },
  ];
  return (
    <section className="winner">
      <header>
        <h3>{SEAT_NAMES[hand.seat]} · {method}</h3>
        <strong>{delta > 0 && '+'}{delta.toLocaleString()}점</strong>
      </header>
      <div className="completed-hand" role="group" aria-label="완성패">
        <div>{hand.concealed.map(id => <TileView key={id} tileId={id} size="sm" />)}</div>
        {hand.melds.map(meld => (
          <div key={meld.tiles[0]} data-label={meldNames[meld.kind]} role="group" aria-label={meldNames[meld.kind]}>
            {meld.tiles.map(id => <TileView key={id} tileId={id} size="sm" />)}
          </div>
        ))}
        <div className="win-tile" data-label={method} role="group" aria-label={`화료패 ${tileIdToLabel(winningTileId)}`}>
          <TileView tileId={winningTileId} size="sm" />
        </div>
      </div>
      <ul className="yaku-list">
        {score.yaku.map(y => (
          <li key={y.id} className="yaku-item">
            <span>{y.name}</span>
            <span>{y.yakuman > 0 ? `${y.yakuman}배 역만` : `${y.han}판`}</span>
          </li>
        ))}
        {bonuses.filter(b => b.han > 0).map(b => (
          <li key={b.name} className="yaku-item"><span>{b.name}</span><span>{b.han}판</span></li>
        ))}
      </ul>
      <strong>{score.yakumanCount === 0 && `${score.han}판 ${score.fu}부 `}{score.limitLabel}</strong>
    </section>
  );
}

export function Settlement({ obs, onNext }: { obs: SeatObservation; onNext: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    modal?.querySelector('h2')?.focus();
    return () => modal?.close();
  }, []);
  const result = obs.roundResult;
  if (!result) return null;
  return (
    <dialog ref={dialog} className="modal-card settlement" aria-label="국 정산 결과"
      onCancel={event => event.preventDefault()}>
      <div className="settlement-scroll">
        <div className="round-caption">{windToLabelKo(obs.roundWind)} {obs.roundNumber + 1}국 · {obs.honba}본장</div>
        <h2 tabIndex={-1}>
          {result.kind === 'tsumo' && `${SEAT_NAMES[result.winnerSeat]} 쯔모 화료`}
          {result.kind === 'ron' && `${result.winners.length === 2 ? '더블론' : '론 화료'} · ${SEAT_NAMES[result.fromSeat]} 방총`}
          {result.kind === 'exhaustive_draw' && '황패유국'}
          {result.kind === 'abortive_draw' && `도중유국 (${result.reasonLabel})`}
        </h2>
        {obs.winningHands.map(hand => <Winner key={hand.seat} hand={hand} />)}
        {result.kind === 'exhaustive_draw' && (
          <p>텐파이　{result.tenpaiSeats.map(s => SEAT_NAMES[s]).join(', ') || '없음'}</p>
        )}
        <table className="score-table">
          <thead><tr><th>좌석</th><th>현재 점수</th><th>변동</th></tr></thead>
          <tbody>
            {obs.seats.map(s => {
              const delta = result.scoreDeltas[s.seat];
              return (
                <tr key={s.seat}>
                  <td>{SEAT_NAMES[s.seat]}</td>
                  <td>{s.score.toLocaleString()}점</td>
                  <td className={delta > 0 ? 'gain' : delta < 0 ? 'loss' : ''}>
                    {delta > 0 && '+'}{delta.toLocaleString()}점
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <footer>
        <span>{result.matchEnds ? '대국 종료' : result.dealerContinues ? '친 연장' : '친 교대'}</span>
        <button className="btn btn-primary" onClick={onNext}>
          {result.matchEnds ? '최종 결과 보기' : '다음 국'}
        </button>
      </footer>
    </dialog>
  );
}
