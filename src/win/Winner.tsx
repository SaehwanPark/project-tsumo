import { useLayoutEffect, useRef, useState } from 'react';
import { SEAT_NAMES } from '../components/MahjongBoard';
import { TileView } from '../components/TileView';
import { getCharacterMeta } from '../components/ability-labels';
import { doraFromIndicator, tileIdToLabel, type SeatObservation, type WinningHand } from '../engine';
import { winGrade } from './style';
import { guide, opennessHint, type ItemId } from './guide';
import { highlightFor, scoredGroups, type TileGroup } from './groups';
import { paymentLines, scoreItems, scoreWords, type Cue } from './summary';

const meldNames = { chi: '치', pon: '퐁', minkan: '명깡', kakan: '가깡', ankan: '안깡' };
const groupNames = { pair: '한 쌍', shuntsu: '연속패', koutsu: '같은 패', kantsu: '깡', single: '낱장' };

function groupLabel(group: TileGroup) {
  const name = group.meld ? meldNames[group.meld] : groupNames[group.type];
  return `${name} ${group.ids.map(tileIdToLabel).join(' ')}`;
}

function CompletedHand({ hand, groups, selected }: {
  hand: WinningHand;
  groups: readonly TileGroup[];
  selected: readonly TileGroup[];
}) {
  const marked = new Set(selected.flatMap(g => g.ids));
  const count = groups.reduce((n, g) => n + g.ids.length, 0);
  const gap = groups.length > 7 ? 0.35 : 1.35;
  const width = (99 - gap * (groups.length - 1)) / count;
  const method = hand.method === 'ron' ? '론' : '쯔모';
  return (
    <div className="completed-hand" role="group" aria-label="완성패" style={{ gap: `${gap}cqw` }}>
      {groups.map(group => (
        <div key={group.ids[0]} role="group" aria-label={groupLabel(group)}
          className={group.ids.every(id => marked.has(id)) ? 'marked-group' : ''}
          data-label={group.meld ? meldNames[group.meld] : undefined}>
          {group.ids.map(id => (
            <span key={id} className={`${id === hand.winningTileId ? 'win-tile' : ''} ${marked.has(id) ? 'marked' : ''}`}
              style={{ width: `${width}cqw` }} data-label={id === hand.winningTileId ? method : undefined}>
              <TileView tileId={id} size="sm" />
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

interface WinnerProps {
  current: boolean;
  obs: SeatObservation;
  hand: WinningHand;
  cue: Cue | null;
  stop: () => void;
  play: (cues: readonly Cue[]) => void;
}

export function Winner({ obs, hand, current, cue, stop, play }: WinnerProps) {
  const { score, seat, method, delta } = hand;
  const grade = winGrade(score);
  const player = obs.seats[seat];
  const items = scoreItems(score);
  const [chosen, choose] = useState<{ id: ItemId } | null>(null);
  const reading = cue?.seat === seat ? cue : null;
  const active = items.find(item => item.id === reading?.target) ?? items.find(item => item.id === chosen?.id) ?? items[0];
  const groups = scoredGroups(hand);
  const highlight = active ? highlightFor(active.id, groups, hand, obs) : { groups: [], condition: null };
  const indicators = active?.id === 'dora' ? obs.doraIndicators :
    active?.id === 'uraDora' ? hand.uraDoraIndicators : [];
  const showRuns = active && ['sanshoku_doujun', 'sanshoku_doukou', 'ittsu'].includes(active.id);
  const closed = hand.melds.every(m => m.kind === 'ankan');
  const card = useRef<HTMLElement>(null);
  const selectedByUser = useRef(false);

  useLayoutEffect(() => {
    if (!reading && !selectedByUser.current) return;
    selectedByUser.current = false;
    const panel = card.current;
    if (!panel) return;
    const speaking = panel.querySelector('.speaking');
    if (reading && reading.target !== active?.id) {
      speaking?.scrollIntoView({ block: 'nearest' });
      return;
    }
    // 더블론의 다음 손을 화면 아래쪽에서 선택해도 패와 이유가 함께 보이게 한다.
    const details = panel.querySelector('.hand-details');
    const container = panel.closest('.settlement-scroll');
    if (details && container && details.clientHeight < container.clientHeight) {
      details.scrollIntoView({ block: 'nearest' });
    } else {
      (speaking ?? panel.querySelector('button[aria-pressed="true"]'))?.scrollIntoView({ block: 'center' });
    }
  }, [chosen, reading, active?.id]);

  return (
    <section className="winner" data-grade={grade} data-current={current} ref={card} aria-label={`${SEAT_NAMES[seat]} 정산`}>
      <header className={reading?.target === 'seat' ? 'speaking' : ''}>
        <h3>{SEAT_NAMES[seat]} · {method === 'tsumo' ? '쯔모' : '론'}</h3>
        <strong>{delta > 0 && '+'}{delta.toLocaleString()}점</strong>
      </header>
      {score.limitLabel && (
        <div className="grade-banner">
          <b>{score.limitLabel}</b>
          {grade === 'yakuman' && <span>{score.yaku.map(y => y.name).join(' · ')}</span>}
        </div>
      )}
      <div className="hand-caption">
        {obs.abilityEnabled && `${getCharacterMeta(player.characterId).name} · `}
        {closed ? '멘젠' : '부로'} · 화료패 {tileIdToLabel(hand.winningTileId)}
      </div>
      <div className="hand-details">
        <CompletedHand hand={hand} groups={groups} selected={highlight.groups} />
        {([false, true] as const).map(bonus => {
          const section = items.filter(item => item.bonus === bonus);
          if (!section.length) return null;
          return (
            <div className="score-items" key={String(bonus)} role="group" aria-label={bonus ? '보너스' : '역'}>
              <span>{bonus ? '보너스' : '역'}</span>
              {section.map(({ id, name, value }) => (
                <button key={id} type="button" aria-pressed={id === active?.id}
                  className={reading?.target === id ? 'speaking' : ''}
                  onClick={() => { selectedByUser.current = true; stop(); choose({ id }); }}>
                  {name} <b>{value}</b>
                </button>
              ))}
            </div>
          );
        })}
        {active && (
          <div className="reason">
            <header>
              <strong>{active.name} · {active.value}</strong>
              <button type="button" onClick={() => play([{ seat, target: active.id, words: [active.id], explanation: true }])}>
                설명 듣기
              </button>
            </header>
            <div aria-live="polite">
              {highlight.condition && <div className="condition">{highlight.condition}</div>}
              {showRuns && (
                <div className="matched-runs" aria-label="완성패에서 찾은 세 묶음">
                  {highlight.groups.map(group => (
                    <div key={group.kind}>{group.ids.map(id => <TileView key={id} tileId={id} size="xs" />)}</div>
                  ))}
                </div>
              )}
              {!!indicators.length && (
                <div className="indicator-pairs">
                  표시패
                  {indicators.map((kind, i) => (
                    <span key={i}><TileView kind={kind} size="xs" /> → <TileView kind={doraFromIndicator(kind)} size="xs" /></span>
                  ))}
                </div>
              )}
              <p>{guide[active.id]} {opennessHint(active.id, closed)}</p>
              {highlight.groups.length > 0 && (
                <span className="visually-hidden">강조한 패 묶음　{highlight.groups.map(groupLabel).join(', ')}</span>
              )}
            </div>
          </div>
        )}
      </div>
      <div className={`score-total ${reading?.target === 'total' ? 'speaking' : ''}`}>
        {scoreWords(score).join(' ')}
      </div>
      <dl className="payment-lines" aria-label="기본 지급액과 추가 점수">
        {paymentLines(hand, obs).map(line => (
          <div key={line.label} className={reading?.target === 'payment' && reading.words[0] === line.label ? 'speaking' : ''}>
            <dt>{line.label}</dt><dd>{line.value}</dd>
          </div>
        ))}
      </dl>
      {hand.paoSeat !== null && <small>책임지불 · {SEAT_NAMES[hand.paoSeat]}</small>}
    </section>
  );
}
