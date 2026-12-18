import { RevealedTiles } from '../win/RevealedTiles';
import type { Presentation } from '../win/reveal';
import { gameMode, modes } from './rosters';
import { formatPublicAbility, getCharacterMeta } from './ability-labels';
import { MeldView } from './MeldView';
import {
  tileIdToKind,
  tileKindToLabel,
  windToLabelKo,
  type SeatObservation,
  type TileKind,
} from '../engine';
import { TileView } from './TileView';

export const SEAT_NAMES = ['나', '하가 (CPU 1)', '대면 (CPU 2)', '상가 (CPU 3)'] as const;

export function playerHand(obs: SeatObservation, presentation: Presentation | null, autoSort: boolean) {
  // 쯔모패는 원래 내 손에 있고, 론패는 내 공개 차례에만 맨 끝에 붙인다.
  const winningTile = presentation?.reveals.find(hand => hand.seat === obs.mySeat)?.winningTileId ??
    obs.winningHands.find(hand => hand.seat === obs.mySeat && hand.method === 'tsumo')?.winningTileId;
  const drawn = winningTile ?? obs.drawnTileId;
  if (!autoSort && winningTile === undefined) return { tiles: obs.myHand, drawn };
  const rest = obs.myHand.filter(id => id !== drawn);
  if (autoSort) rest.sort((a, b) => a - b);
  return { tiles: drawn === null ? rest : [...rest, drawn], drawn };
}

interface BoardProps {
  readonly presentation?: Presentation | null;
  readonly ranked: boolean;
  readonly obs: SeatObservation;
  readonly doraKinds: readonly TileKind[];
  readonly beginnerGuide: boolean;
  readonly highlight: TileKind | null;
  readonly onHover: (kind: TileKind | null) => void;
}

// 왕패를 포함한 남은 장수만 표현한다. 실제 패산 순서나 뒷면 정보는 사용하지 않는다.
const sides = [
  { seat: 0, position: 'bottom', offset: 50, stacks: 11 },
  { seat: 1, position: 'right', offset: 28, stacks: 11 },
  { seat: 2, position: 'top', offset: 0, stacks: 14 },
  { seat: 3, position: 'left', offset: 72, stacks: 11 },
] as const;

export function MahjongBoard({ presentation, ranked, obs, doraKinds, beginnerGuide, highlight, onHover }: BoardProps) {
  const renderOpponentArea = (
    seatIdx: 1 | 2 | 3,
    areaClass: string,
    vertical: boolean
  ) => {
    const seat = obs.seats[seatIdx];
    const reveal = presentation?.reveals.find(r => r.seat === seatIdx);
    const declaration = presentation?.mode === 'table' && presentation.winner?.seat === seatIdx
      ? presentation.winner : null;
    const isTurn = obs.turnSeat === seatIdx;
    return (
      <article key={seatIdx} className={areaClass} aria-label={SEAT_NAMES[seatIdx]}>
        <div className={`opp-plate ${isTurn ? 'turn-active' : ''}`}>
          <span className="badge">{windToLabelKo(seat.wind)}</span>
          <strong>{SEAT_NAMES[seatIdx]}</strong>
          {seat.isDealer && <span className="badge badge-dealer">친</span>}
          {seat.isRiichi && (
            <>
              <span className="badge badge-riichi">리치</span>
              <span className="riichi-stick" title="리치봉 1,000점" aria-hidden="true" />
            </>
          )}
          {obs.abilityEnabled && seat.characterId !== 'none' && (
            <span className="badge badge-ability" title={seat.abilitySummary}>
              {formatPublicAbility(seat)}
            </span>
          )}
          {obs.abilityObservation?.tenpaiSeats?.includes(seatIdx) && (
            <span className="badge badge-riichi">텐파이 감지</span>
          )}
          {(() => {
            const suitInfo = obs.abilityObservation?.opponentHandSuits?.find(
              (s) => s.seat === seatIdx
            );
            if (!suitInfo) return null;
            const { m, p, s, z } = suitInfo.counts;
            return (
              <span className="badge badge-ability" title="상대 손패 수종 분포">
                만{m}·통{p}·삭{s}·자{z}
              </span>
            );
          })()}
          <span className="seat-score">{seat.score.toLocaleString()}점</span>
          {declaration && <strong role="status" className="declaration">
            <small>{obs.abilityEnabled ? getCharacterMeta(seat.characterId).name : SEAT_NAMES[seatIdx]}</small>
            {declaration.method === 'tsumo' ? '쯔모!' : '론!'}
          </strong>}
        </div>

        <div className={`opponent-tiles${reveal ? ' declared' : ''}`}>
          <div
            className={vertical ? 'standing-hand-v' : 'standing-hand-h'}
            aria-label={reveal ? '공개한 손패' : `${SEAT_NAMES[seatIdx]} 손패 (${seat.handCount}장)`}
          >
            {Array.from({ length: seat.handCount }).map((_, idx) =>
              vertical ? (
                <span key={idx} className="side-tile-back" aria-hidden="true" />
              ) : (
                <TileView key={idx} faceDown size="xs" />
              )
            )}
            {reveal && <RevealedTiles reveal={reveal} />}
          </div>

          {seat.melds.length > 0 && (
            <div className="melds-row" aria-label={`${SEAT_NAMES[seatIdx]} 부로`}>
              {seat.melds.map((m, mIdx) => (
                <MeldView
                  key={mIdx}
                  meld={m}
                  size="xs"
                  doraIndicators={obs.doraIndicators}
                  onHover={onHover}
                />
              ))}
            </div>
          )}
        </div>
      </article>
    );
  };

  return (
    <section className="mahjong-board" aria-label="마작 탁">
      {renderOpponentArea(2, 'opp-top', false)}
      {renderOpponentArea(3, 'opp-left', true)}
      {renderOpponentArea(1, 'opp-right', true)}
      <aside className="dora-box" aria-label="도라 표시패">
        <div className="match-mode">{ranked ? '장기 랭크' : modes[gameMode(obs.abilityEnabled, obs.seats[0].characterId)]} · {obs.mode === 'east' ? '동풍전' : '반장전'}</div>
        <div className="dora-rack">
          {Array.from({ length: 5 }, (_, index) => {
            const kind = obs.doraIndicators[index];
            return kind === undefined
              ? <TileView key={index} faceDown size="sm" />
              : <TileView key={index} kind={kind} size="sm" highlighted={highlight === kind} onHover={onHover} />;
          })}
        </div>
        <div className="counters">
          <span><i className="honba-stick" /> {obs.honba}본장</span>
          <span><i className="riichi-stick" /> 공탁 {obs.kyoutaku}</span>
        </div>
        {beginnerGuide && <div className="dora-hint">도라　{doraKinds.map(tileKindToLabel).join(' · ')}</div>}
      </aside>
      <section className="table-center-arena" aria-label="탁 중앙 정보">
        <div className="center-compass">
          <div className="compass-core">
            {presentation && presentation.mode !== 'score' ? <span className="skip-label">정산 보기<kbd>Space</kbd></span> : <>
              <strong>{windToLabelKo(obs.roundWind)} {obs.roundNumber + 1}국</strong>
              <span>남은 패 <b>{obs.remainingWallCount}</b></span>
            </>}
          </div>
        </div>
        {sides.map(({ seat, position, offset, stacks }) => {
          const player = obs.seats[seat];
          const river = player.discards.filter((d) => d.calledBySeat === null);
          const count = Math.min(stacks * 2, Math.max(0, obs.remainingWallCount + 14 - offset));
          const active = obs.turnSeat === seat;
          return (
            <div key={seat} className={`table-side side-${position}`}>
              <div className={`score-edge ${active ? 'active' : ''}`} aria-current={active}>
                <span className={player.isDealer ? 'dealer' : ''}>{windToLabelKo(player.wind)}</span>
                {player.score}
                {player.isRiichi && <i className="riichi-stick" title="리치봉 1,000점" />}
              </div>
              <div className="river" aria-label={seat === 0 ? '내 버림패' : `${SEAT_NAMES[seat]} 버림패`}>
                {[0, 6, 12].map((start) => (
                  <div className="river-row" key={start}>
                    {river.slice(start, start === 12 ? undefined : start + 6).map((d) => (
                      <span key={d.tileId} className={d.tileId === obs.discardedTileId ? 'latest-discard' : ''}>
                        <TileView
                          tileId={d.tileId}
                          size="sm"
                          isTsumogiri={d.isTsumogiri}
                          isRiichi={d.isRiichi}
                          highlighted={highlight === tileIdToKind(d.tileId)}
                          isDora={doraKinds.includes(tileIdToKind(d.tileId))}
                          onHover={onHover}
                        />
                      </span>
                    ))}
                  </div>
                ))}
              </div>
              <div className="wall" aria-label={`${SEAT_NAMES[seat]} 앞 패산 ${count}장`}>
                {Array.from({ length: Math.ceil(count / 2) }, (_, index) => {
                  const indicator = seat === 2 ? obs.doraIndicators[index - 2] : undefined;
                  return (
                    <span key={index} className={index * 2 + 1 === count ? 'wall-stack single' : 'wall-stack'}>
                      {indicator !== undefined && <TileView kind={indicator} size="xs" onHover={onHover} />}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>
    </section>
  );
}
