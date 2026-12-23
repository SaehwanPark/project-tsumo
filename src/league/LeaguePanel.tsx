import { useMemo, useState } from 'react';
import { getCharacterMeta } from '../components/ability-labels';
import { getRoundOffset, standings, tableCount, tier, type League } from './league';

function name(id: string) {
  return getCharacterMeta(id).name;
}

function signed(value: number) {
  return value > 0 ? '+' + value : String(value);
}

export function LeaguePanel({ league, onStart, onEnd, disabled }: {
  league: League; onStart: () => void; onEnd: () => void; disabled: boolean;
}) {
  const { board, games, gameMeta } = useMemo(() => standings(league), [league]);
  const [limit, setLimit] = useState(tableCount);
  const [mine, setMine] = useState(true);
  const me = board.find(row => row.id === league.player);
  if (!me) return null;
  const pending = league.history.length % tableCount;
  const nextRound = getRoundOffset(league) + Math.floor(league.history.length / tableCount) + 1;
  const lastMineIdx = [...gameMeta].map((m, idx) => ({ m, idx })).reverse().find(({ m }) => m.isMine)?.idx;
  const last = lastMineIdx !== undefined ? games[lastMineIdx]?.find(row => row.id === me.id) : undefined;
  const history = games.map((rows, i) => ({ rows, i, meta: gameMeta[i]! })).reverse().filter(({ meta }) => !mine || meta.isMine);
  function confirmEnd() {
    if (window.confirm(`${name(league.player)}의 랭크를 종료할까요?\n\n진행 중인 랭크 대국과 리그 전체 전적·등급이 삭제되며 복구할 수 없습니다. 일반 대국 저장은 유지됩니다.\n종료 후 캐릭터와 대국 길이를 다시 선택할 수 있습니다.`)) {
      onEnd();
    }
  }
  return <section className="league picker">
    <h2>장기 랭크 · {league.mode === 'east' ? '동풍전' : '반장전'}</h2>
    <strong>{name(me.id)} · {tier(me.lp)}</strong>
    <p>MMR {me.mmr} · {me.games}전 {me.wins}승{last && ` · 직전 경기 ${signed(last.change)} LP / ${signed(last.delta)} MMR`}</p>
    {pending ? <p role="status">CPU 대국 진행 중 · {pending - 1} / {tableCount - 1}탁 완료</p> :
      <button className="btn btn-primary" disabled={disabled} onClick={onStart}>{nextRound}회차 이어하기</button>}
    <details>
      <summary>리그 순위 · {board.length}명</summary>
      <p>순위는 LP, 동점이면 MMR 순입니다. 세 상대와의 승패로 MMR을 계산합니다. 1·2위는 LP를 얻고 3·4위는 잃으며, MMR에 따라 증감 폭이 달라집니다.</p>
      <p>아이언부터 다이아몬드까지 100 LP마다 한 단계씩 승강합니다. 마스터부터는 500 LP에 그랜드마스터, 1,000 LP에 챌린저가 됩니다.</p>
      <table className="score-table"><thead><tr><th>순위</th><th>선수</th><th>티어</th><th>MMR</th><th>대국 / 1위</th></tr></thead>
        <tbody>{board.map((row, i) => <tr key={row.id} className={row.id === me.id ? 'my-rank' : ''}>
          <td>{i + 1}</td><td>{name(row.id)}{row.id === me.id && ' (나)'}</td><td>{tier(row.lp)}</td>
          <td>{row.mmr}</td><td>{row.games} / {row.wins}</td>
        </tr>)}</tbody>
      </table>
    </details>
    <details>
      <summary>경기 기록 · 총 {games.length}탁</summary>
      <label><input type="checkbox" checked={mine} onChange={event => setMine(event.target.checked)} />내 경기만 보기</label>
      {history.slice(0, limit).map(({ rows, i, meta }) => <article key={i}>
        <strong>{meta.round}회차 · {meta.table ? `CPU ${meta.table}탁` : '내 경기'}</strong>
        {rows.map((row, rank) => <div key={row.id}>{rank + 1}위 {name(row.id)} · {row.score}점 · {signed(row.change)} LP · {signed(row.delta)} MMR</div>)}
      </article>)}
      {limit < history.length && <button className="btn" onClick={() => setLimit(limit + tableCount)}>이전 경기 더 보기</button>}
    </details>
    <button type="button" className="btn league-end" onClick={confirmEnd}>랭크 종료</button>
  </section>;
}
