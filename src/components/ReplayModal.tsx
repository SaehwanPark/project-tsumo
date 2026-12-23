import { useMemo, useState, type ReactElement } from 'react';
import {
  replayMatch,
  doraFromIndicator,
  type TileKind,
  observeMatch,
  stepMatch,
  tileIdToKind,
  tileIdToLabel,
  tileKindToLabel,
  windToLabelKo,
  type MatchState,
  type RoundRecord,
  getWaits,
} from '../engine';
import { settledTable } from '../win/reveal';
import { MahjongBoard, SEAT_NAMES, playerHand } from './MahjongBoard';
import { formatSuitKo } from './ability-labels';
import { MeldView } from './MeldView';
import { TileView } from './TileView';

interface ReplayModalProps {
  readonly ranked: boolean;
  readonly flatTable: boolean;
  readonly finalState: MatchState;
  readonly onClose: () => void;
}

export function ReplayModal({ ranked, finalState, flatTable, onClose }: ReplayModalProps): ReactElement {
  const [highlight, setHighlight] = useState<TileKind | null>(null);
  const rounds = finalState.roundHistory;
  const [roundIdx, setRoundIdx] = useState(0);

  const roundStates = useMemo(() => {
    const selectedRound: RoundRecord | undefined = rounds[roundIdx];
    if (!selectedRound) return [];

    const initial = replayMatch(finalState.config, finalState.actionLog.slice(0, selectedRound.actionStartIndex));
    if (!initial.ok) return [];
    let cur = initial.state;

    const snapshots: Array<{
      state: MatchState;
      lastActionText: string;
    }> = [{ state: cur, lastActionText: '배패 완료 (국 시작)' }];

    for (let i = selectedRound.actionStartIndex; i < selectedRound.actionEndIndex; i += 1) {
      const entry = finalState.actionLog[i];
      if (!entry) break;
      const res = stepMatch(cur, entry.seat, entry.action);
      if (!res.ok) break;
      cur = res.state;
      const act = entry.action;
      let text = `${SEAT_NAMES[entry.seat]}: `;
      if (act.type === 'discard') {
        text += `${tileIdToLabel(act.tileId)} 버림${act.riichi ? ' (리치)' : ''}`;
      } else if (act.type === 'tsumo') text += '쯔모';
      else if (act.type === 'ron') text += '론';
      else if (act.type === 'chi') text += '치';
      else if (act.type === 'pon') text += '퐁';
      else if (act.type === 'minkan' || act.type === 'ankan' || act.type === 'kakan') text += '깡';
      else if (act.type === 'pass') text += '넘기기';
      else if (act.type === 'declare_suit') text += `${formatSuitKo(act.suit)} 선언`;
      else if (act.type === 'seal_target') text += `좌석 ${act.targetSeat + 1} 표적 봉인`;
      else if (act.type === 'abandon_goal') text += '목표 포기';
      else if (act.type === 'kyuushu') text += '구종구패 유국';
      else text += '다음 국';
      snapshots.push({ state: cur, lastActionText: text });
    }
    return snapshots;
  }, [finalState, rounds, roundIdx]);

  const [stepIdx, setStepIdx] = useState(0);
  const clampedStep = Math.min(stepIdx, Math.max(0, roundStates.length - 1));
  const currentSnap = roundStates[clampedStep];
  const obs = currentSnap ? observeMatch(currentSnap.state, 0) : null;
  const waits = obs && !obs.roundResult && obs.myHand.length % 3 === 1
    ? getWaits(obs.myHand.map(tileIdToKind), obs.seats[0].melds.length)
    : [];

  if (!obs || !currentSnap) {
    return <button className="btn" onClick={onClose}>복기할 국이 없습니다. 돌아가기</button>;
  }

  const doraKinds = obs.doraIndicators.map(doraFromIndicator);
  const presentation = obs.roundResult ? settledTable(obs) : null;
  const { tiles, drawn } = playerHand(obs, presentation, true);
  return (
    <div
      className={`app-shell in-match replay${flatTable ? ' flat-table' : ''}`}
      role="dialog"
      aria-label="패보 복기"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <header className="top-bar">
        <select
          aria-label="복기할 국"
          value={roundIdx}
          onChange={(event) => {
            setRoundIdx(event.target.selectedIndex);
            setStepIdx(0);
          }}
        >
          {rounds.map((round, index) => (
            <option key={index} value={index}>
              {windToLabelKo(round.roundWind)} {round.roundNumber + 1}국 · {round.honba}본장
            </option>
          ))}
        </select>
        <button type="button" className="btn" onClick={onClose}>닫기</button>
      </header>
      <main className="table-stage">
        <MahjongBoard ranked={ranked}
          presentation={presentation}
          obs={obs}
          doraKinds={doraKinds}
          beginnerGuide
          highlight={highlight}
          onHover={setHighlight}
        />
        <section className="my-area" aria-label="복기 조작">
          <div className="replay-state" role="status">
            <strong>패보 복기　{clampedStep + 1} / {roundStates.length}</strong>
            {currentSnap.lastActionText}
            {waits.length > 0 && <span>대기　{waits.map(tileKindToLabel).join(' · ')}</span>}
          </div>
          <div className="replay-actions">
            <button
              type="button"
              className="btn"
              disabled={clampedStep <= 0}
              onClick={() => setStepIdx(0)}
            >
              국 시작
            </button>
            <button
              type="button"
              className="btn"
              disabled={clampedStep <= 0}
              onClick={() => setStepIdx((v) => Math.max(0, v - 1))}
            >
              이전 수
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={clampedStep >= roundStates.length - 1}
              onClick={() => setStepIdx((v) => Math.min(roundStates.length - 1, v + 1))}
            >
              다음 수
            </button>
            <button
              type="button"
              className="btn"
              disabled={clampedStep >= roundStates.length - 1}
              onClick={() => setStepIdx(Math.max(0, roundStates.length - 2))}
            >
              결말 직전
            </button>
          </div>
          <div className="my-hand-melds">
            <div className="hand-row" aria-label="내 손패">
              {tiles.map((tileId) => (
                <TileView
                  key={tileId}
                  tileId={tileId}
                  size="lg"
                  isDrawn={tileId === drawn}
                  isDora={doraKinds.includes(tileIdToKind(tileId))}
                  highlighted={highlight === tileIdToKind(tileId)}
                  onHover={setHighlight}
                />
              ))}
            </div>
            {obs.seats[0].melds.length > 0 && (
              <div className="melds-row" aria-label="내 부로">
                {obs.seats[0].melds.map((meld, index) => (
                  <MeldView key={index} meld={meld} doraIndicators={obs.doraIndicators} onHover={setHighlight} />
                ))}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
