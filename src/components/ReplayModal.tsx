import { useMemo, useState, type ReactElement } from 'react';
import {
  createMatch,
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
import { TileView } from './TileView';

interface ReplayModalProps {
  readonly finalState: MatchState;
  readonly onClose: () => void;
}

const SEAT_NAMES: readonly string[] = ['나', '하가 (CPU 1)', '대면 (CPU 2)', '상가 (CPU 3)'];

export function ReplayModal({ finalState, onClose }: ReplayModalProps): ReactElement {
  const rounds = finalState.roundHistory;
  const [roundIdx, setRoundIdx] = useState(0);

  const roundStates = useMemo(() => {
    const selectedRound: RoundRecord | undefined = rounds[roundIdx];
    if (!selectedRound) return [];

    let cur = createMatch(finalState.config);
    for (let i = 0; i < selectedRound.actionStartIndex; i += 1) {
      const entry = finalState.actionLog[i];
      if (!entry) break;
      const res = stepMatch(cur, entry.seat, entry.action);
      if (res.ok) cur = res.state;
    }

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
      else text += act.type;
      snapshots.push({ state: cur, lastActionText: text });
    }
    return snapshots;
  }, [finalState, rounds, roundIdx]);

  const [stepIdx, setStepIdx] = useState(0);
  const clampedStep = Math.min(stepIdx, Math.max(0, roundStates.length - 1));
  const currentSnap = roundStates[clampedStep];
  const obs = currentSnap ? observeMatch(currentSnap.state, 0) : null;
  const waits = obs && obs.myHand.length % 3 === 1
    ? getWaits(obs.myHand.map(tileIdToKind), obs.seats[0].melds.length)
    : [];

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="패보 복기">
      <div className="modal-card" style={{ maxWidth: 820 }}>
        <div className="seat-header" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>패보 복기</h2>
          <button type="button" className="btn" onClick={onClose}>
            닫기
          </button>
        </div>

        <div className="action-bar" style={{ marginBottom: 12 }}>
          {rounds.map((r, idx) => (
            <button
              key={idx}
              type="button"
              className={`btn ${idx === roundIdx ? 'btn-primary' : ''}`}
              onClick={() => {
                setRoundIdx(idx);
                setStepIdx(0);
              }}
            >
              {windToLabelKo(r.roundWind)} {r.roundNumber + 1}국 ({r.honba}본장)
            </button>
          ))}
        </div>

        {currentSnap && obs && (
          <div>
            <div className="preview-banner" style={{ marginBottom: 10 }}>
              <strong>
                진행 {clampedStep + 1} / {roundStates.length}:
              </strong>{' '}
              <span>{currentSnap.lastActionText}</span>
              {waits.length > 0 && (
                <span className="badge">
                  내 대기: {waits.map(tileKindToLabel).join(' · ')}
                </span>
              )}
            </div>

            <div className="opponents-row" style={{ marginBottom: 10 }}>
              {([3, 2, 1] as const).map((sIdx) => {
                const s = obs.seats[sIdx];
                return (
                  <div key={sIdx} className="seat-card">
                    <div className="seat-header">
                      <span>
                        {windToLabelKo(s.wind)} · {SEAT_NAMES[sIdx]}
                      </span>
                      <span>{s.score.toLocaleString()}점</span>
                    </div>
                    <div className="discards-grid">
                      {s.discards
                        .filter((d) => d.calledBySeat === null)
                        .map((d, i) => (
                          <TileView
                            key={i}
                            tileId={d.tileId}
                            size="sm"
                            isTsumogiri={d.isTsumogiri}
                            isRiichi={d.isRiichi}
                          />
                        ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="seat-card" style={{ marginBottom: 12 }}>
              <div className="seat-header">
                <span>
                  {windToLabelKo(obs.seats[0].wind)} · 나 ({obs.seats[0].score.toLocaleString()}점)
                </span>
                <span>남은 패 {obs.remainingWallCount}장</span>
              </div>
              <div className="discards-grid">
                {obs.seats[0].discards
                  .filter((d) => d.calledBySeat === null)
                  .map((d, i) => (
                    <TileView
                      key={i}
                      tileId={d.tileId}
                      size="sm"
                      isTsumogiri={d.isTsumogiri}
                      isRiichi={d.isRiichi}
                    />
                  ))}
              </div>
              <div className="hand-row">
                {obs.myHand.map((tid) => (
                  <TileView key={tid} tileId={tid} size="md" />
                ))}
              </div>
            </div>

            <div className="action-bar">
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
          </div>
        )}
      </div>
    </div>
  );
}
