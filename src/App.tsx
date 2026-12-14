import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import { ReplayModal } from './components/ReplayModal';
import { TileView } from './components/TileView';
import { chooseCpuAction } from './cpu/cpu';
import {
  calculateShanten,
  CHARACTERS,
  createMatch,
  createPrng,
  doraFromIndicator,
  getWaits,
  observeMatch,
  replayMatch,
  stepMatch,
  tileIdToKind,
  tileIdToLabel,
  tileKindToLabel,
  windToLabelKo,
  type CharacterId,
  type MatchMode,
  type MatchState,
  type PlayerAction,
  type PrngState,
  type TileId,
  type TileKind,
} from './engine';
import {
  clearActiveMatch,
  loadActiveMatch,
  saveActiveMatch,
  type SavedMatchRecord,
} from './storage/match-storage';

const SEAT_NAMES: readonly string[] = ['나', '하가 (CPU 1)', '대면 (CPU 2)', '상가 (CPU 3)'];

function formatRoundTitle(wind: MatchState['roundWind'], num: number): string {
  return `${windToLabelKo(wind)} ${num + 1}국`;
}

const ABILITY_CHARS: readonly CharacterId[] = ['collector', 'painter', 'twins', 'sentinel'];

function formatSuitKo(suit: 'm' | 'p' | 's'): string {
  return suit === 'm' ? '만수' : suit === 'p' ? '통수' : '삭수';
}

function formatPublicAbility(
  charId: CharacterId,
  declaredSuit: 'm' | 'p' | 's' | null,
  remainingCharges: number | null
): string {
  const name = CHARACTERS[charId].name;
  if (charId === 'painter' && declaredSuit !== null) {
    return `${name} · ${formatSuitKo(declaredSuit)}(${remainingCharges ?? 0}회)`;
  }
  return name;
}

export function App(): ReactElement {
  const [mode, setMode] = useState<MatchMode>('east');
  const [abilityEnabled, setAbilityEnabled] = useState(false);
  const [characters, setCharacters] = useState<
    readonly [CharacterId, CharacterId, CharacterId, CharacterId]
  >(['collector', 'painter', 'twins', 'sentinel']);
  const [matchState, setMatchState] = useState<MatchState | null>(null);
  const [cpuPrng, setCpuPrng] = useState<PrngState>(() => createPrng(12345));
  const [savedRecord, setSavedRecord] = useState<SavedMatchRecord | null>(() =>
    loadActiveMatch()
  );
  const [showReplay, setShowReplay] = useState(false);
  const [showShantenHelper, setShowShantenHelper] = useState(false);
  const [selectedTileId, setSelectedTileId] = useState<TileId | null>(null);
  const [riichiMode, setRiichiMode] = useState(false);
  const [hoveredKind, setHoveredKind] = useState<TileKind | null>(null);
  const [cpuDelayMs, setCpuDelayMs] = useState(260);
  const [noCallToggle, setNoCallToggle] = useState(false);
  const [autoWinToggle, setAutoWinToggle] = useState(false);
  const [riichiAutoToggle, setRiichiAutoToggle] = useState(false);
  const [autoSort, setAutoSort] = useState(true);

  const startNewMatch = useCallback(
    (
      selectedMode: MatchMode,
      withAbility: boolean,
      selectedChars: readonly [CharacterId, CharacterId, CharacterId, CharacterId]
    ) => {
      const seed = Math.floor(Date.now() % 1000000000) || 20261213;
      const fresh = createMatch({
        seed,
        mode: selectedMode,
        abilityEnabled: withAbility,
        characters: withAbility ? selectedChars : ['none', 'none', 'none', 'none'],
      });
    const freshCpuPrng = createPrng((seed ^ 0x517cc1b7) >>> 0);
    setMatchState(fresh);
    setCpuPrng(freshCpuPrng);
    setShowReplay(false);
    setSelectedTileId(null);
    setRiichiMode(false);
    saveActiveMatch({
      config: fresh.config,
      actionLog: [],
      cpuPrng: freshCpuPrng,
      savedAt: new Date().toISOString(),
    });
    setSavedRecord(loadActiveMatch());
  }, []);

  const resumeSavedMatch = useCallback(() => {
    if (!savedRecord) return;
    const replayed = replayMatch(savedRecord.config, savedRecord.actionLog);
    if (replayed.ok) {
      setMode(savedRecord.config.mode);
      setAbilityEnabled(savedRecord.config.abilityEnabled === true);
      if (savedRecord.config.characters) {
        setCharacters(savedRecord.config.characters);
      }
      setMatchState(replayed.state);
      setCpuPrng(savedRecord.cpuPrng);
      setShowReplay(false);
      setSelectedTileId(null);
      setRiichiMode(false);
    }
  }, [savedRecord]);

  // Persist active match state after transitions
  useEffect(() => {
    if (!matchState) return;
    if (matchState.phase.type === 'match_result') {
      clearActiveMatch();
      setSavedRecord(null);
      return;
    }
    saveActiveMatch({
      config: matchState.config,
      actionLog: matchState.actionLog,
      cpuPrng,
      savedAt: new Date().toISOString(),
    });
  }, [matchState, cpuPrng]);

  const dispatchHumanAction = useCallback((action: PlayerAction) => {
    setMatchState((prev) => {
      if (!prev) return prev;
      const res = stepMatch(prev, 0, action);
      if (!res.ok) return prev;
      return res.state;
    });
    setSelectedTileId(null);
    setRiichiMode(false);
  }, []);

  const obs = useMemo(
    () => (matchState ? observeMatch(matchState, 0) : null),
    [matchState]
  );

  // CPU & human automation loop
  useEffect(() => {
    if (!matchState || !obs) return;
    if (matchState.phase.type === 'match_result' || matchState.phase.type === 'round_result') {
      return;
    }

    // Human automation toggles
    if (obs.legalActions.length > 0) {
      if (autoWinToggle) {
        const winAct =
          obs.legalActions.find((a) => a.type === 'tsumo') ??
          obs.legalActions.find((a) => a.type === 'ron');
        if (winAct) {
          const t = setTimeout(() => dispatchHumanAction(winAct), 120);
          return () => clearTimeout(t);
        }
      }
      if (noCallToggle && obs.phaseType === 'call_response') {
        const hasRon = obs.legalActions.some((a) => a.type === 'ron');
        const passAct = obs.legalActions.find((a) => a.type === 'pass');
        if (!hasRon && passAct) {
          const t = setTimeout(() => dispatchHumanAction(passAct), 80);
          return () => clearTimeout(t);
        }
      }
      if (riichiAutoToggle && obs.seats[0].isRiichi && obs.phaseType === 'discard') {
        const onlyNormalDiscard =
          obs.legalActions.length === 1 && obs.legalActions[0]?.type === 'discard';
        if (onlyNormalDiscard && obs.legalActions[0]) {
          const act = obs.legalActions[0];
          const t = setTimeout(() => dispatchHumanAction(act), 140);
          return () => clearTimeout(t);
        }
      }
      return;
    }

    // Check which CPU seat has legal actions
    const timer = setTimeout(() => {
      setMatchState((prev) => {
        if (!prev) return prev;
        let currentPrng = cpuPrng;
        for (const s of [1, 2, 3] as const) {
          const cpuObs = observeMatch(prev, s);
          if (cpuObs.legalActions.length > 0) {
            const { action, nextPrng } = chooseCpuAction(cpuObs, currentPrng, {
              level: 'standard',
            });
            currentPrng = nextPrng;
            const res = stepMatch(prev, s, action);
            if (res.ok) {
              setCpuPrng(currentPrng);
              return res.state;
            }
          }
        }
        return prev;
      });
    }, cpuDelayMs);

    return () => clearTimeout(timer);
  }, [
    matchState,
    obs,
    cpuPrng,
    cpuDelayMs,
    noCallToggle,
    autoWinToggle,
    riichiAutoToggle,
    dispatchHumanAction,
  ]);

  // Display hand: sorted closed tiles + drawn tile separated at the end
  const displayHand = useMemo(() => {
    if (!obs) return [];
    const base = obs.myHand;
    if (!autoSort) return [...base];
    const drawn = obs.drawnTileId;
    if (drawn === null) return [...base].sort((a, b) => a - b);
    const rest = base.filter((id) => id !== drawn).sort((a, b) => a - b);
    return [...rest, drawn];
  }, [obs, autoSort]);

  const riichiDiscardCandidates = useMemo(() => {
    if (!obs) return new Map<TileId, TileKind[]>();
    const map = new Map<TileId, TileKind[]>();
    for (const a of obs.legalActions) {
      if (a.type === 'discard' && a.riichi) {
        const remaining = obs.myHand
          .filter((id) => id !== a.tileId)
          .map(tileIdToKind);
        const waits = getWaits(remaining, obs.seats[0].melds.length);
        map.set(a.tileId, waits);
      }
    }
    return map;
  }, [obs]);

  const currentWaits = useMemo(() => {
    if (!obs) return [];
    if (obs.myHand.length % 3 !== 1) return [];
    return getWaits(obs.myHand.map(tileIdToKind), obs.seats[0].melds.length);
  }, [obs]);

  const handleTileClick = useCallback(
    (tileId: TileId) => {
      if (!obs || obs.phaseType !== 'discard' || obs.turnSeat !== 0) return;
      const targetAction = obs.legalActions.find(
        (a) => a.type === 'discard' && a.tileId === tileId && a.riichi === riichiMode
      );
      if (!targetAction) return;

      if (selectedTileId === tileId) {
        dispatchHumanAction(targetAction);
      } else {
        setSelectedTileId(tileId);
      }
    },
    [obs, riichiMode, selectedTileId, dispatchHumanAction]
  );

  // Keyboard navigation for my hand
  useEffect(() => {
    if (!obs || obs.phaseType !== 'discard' || obs.turnSeat !== 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (displayHand.length === 0) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const curIdx = selectedTileId !== null ? displayHand.indexOf(selectedTileId) : -1;
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        const nextIdx =
          curIdx === -1
            ? delta > 0
              ? 0
              : displayHand.length - 1
            : (curIdx + delta + displayHand.length) % displayHand.length;
        const nextId = displayHand[nextIdx];
        if (nextId !== undefined) setSelectedTileId(nextId);
      } else if (e.key === 'Enter' || e.key === ' ') {
        if (selectedTileId !== null) {
          const act = obs.legalActions.find(
            (a) => a.type === 'discard' && a.tileId === selectedTileId && a.riichi === riichiMode
          );
          if (act) {
            e.preventDefault();
            dispatchHumanAction(act);
          }
        }
      } else if (e.key === 'Escape') {
        setSelectedTileId(null);
        setRiichiMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [obs, displayHand, selectedTileId, riichiMode, dispatchHumanAction]);

  const doraKinds = useMemo(
    () => (obs ? obs.doraIndicators.map(doraFromIndicator) : []),
    [obs]
  );

  const activeHighlightKind =
    hoveredKind ?? (selectedTileId !== null ? tileIdToKind(selectedTileId) : null);

  if (!matchState || !obs) {
    return (
      <div className="app-shell">
        <header className="top-bar">
          <span className="brand-title">프로젝트: 쯔모</span>
        </header>
        <main className="start-screen">
          <h1>프로젝트: 쯔모</h1>
          <p className="start-subtitle">
            브라우저에서 CPU 세 명과 곧장 즐기는 4인 리치마작입니다. 한국어 용어와
            대기패·후리텐 안내를 함께 제공합니다.
          </p>

          <div className="option-group">
            <span className="option-label">대전 방식</span>
            <div className="mode-buttons">
              <button
                type="button"
                className={`btn ${!abilityEnabled ? 'btn-primary' : ''}`}
                onClick={() => setAbilityEnabled(false)}
              >
                일반전 (기본)
              </button>
              <button
                type="button"
                className={`btn ${abilityEnabled ? 'btn-primary' : ''}`}
                onClick={() => setAbilityEnabled(true)}
              >
                능력전
              </button>
            </div>
          </div>

          {abilityEnabled && (
            <div className="option-group">
              <span className="option-label">내 캐릭터 선택 (중복 가능)</span>
              <div className="mode-buttons" style={{ marginBottom: 10 }}>
                {ABILITY_CHARS.map((cid) => (
                  <button
                    key={cid}
                    type="button"
                    className={`btn ${characters[0] === cid ? 'btn-primary' : ''}`}
                    onClick={() =>
                      setCharacters([cid, characters[1], characters[2], characters[3]])
                    }
                  >
                    {CHARACTERS[cid].name}
                  </button>
                ))}
              </div>
              <p className="start-subtitle" style={{ marginBottom: 8, fontSize: '0.86rem' }}>
                <strong>{CHARACTERS[characters[0]].name}:</strong>{' '}
                {CHARACTERS[characters[0]].summary}
              </p>
            </div>
          )}

          <div className="option-group">
            <span className="option-label">대국 길이</span>
            <div className="mode-buttons">
              <button
                type="button"
                className={`btn ${mode === 'east' ? 'btn-primary' : ''}`}
                onClick={() => setMode('east')}
              >
                동풍전 (기본)
              </button>
              <button
                type="button"
                className={`btn ${mode === 'hanchan' ? 'btn-primary' : ''}`}
                onClick={() => setMode('hanchan')}
              >
                반장전
              </button>
            </div>
          </div>

          <div className="action-bar">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => startNewMatch(mode, abilityEnabled, characters)}
            >
              대국 시작
            </button>
            {savedRecord && (
              <button
                type="button"
                className="btn"
                onClick={resumeSavedMatch}
              >
                진행 중인 대국 이어하기 ({savedRecord.config.mode === 'east' ? '동풍전' : '반장전'})
              </button>
            )}
          </div>
        </main>
      </div>
    );
  }

  const callActions = obs.legalActions.filter(
    (a) =>
      a.type === 'tsumo' ||
      a.type === 'ron' ||
      a.type === 'chi' ||
      a.type === 'pon' ||
      a.type === 'minkan' ||
      a.type === 'ankan' ||
      a.type === 'kakan' ||
      a.type === 'kyuushu' ||
      a.type === 'declare_suit' ||
      a.type === 'pass'
  );

  const selectedRiichiWaits =
    riichiMode && selectedTileId !== null ? riichiDiscardCandidates.get(selectedTileId) : undefined;

  return (
    <div className="app-shell">
      <header className="top-bar">
        <span className="brand-title">
          프로젝트: 쯔모 · {obs.abilityEnabled ? '능력전' : '일반전'}
        </span>
        <div className="toolbar-controls">
          <button
            type="button"
            className={`toggle-chip ${autoSort ? 'active' : ''}`}
            onClick={() => setAutoSort((v) => !v)}
          >
            자동 이패
          </button>
          <button
            type="button"
            className={`toggle-chip ${noCallToggle ? 'active' : ''}`}
            onClick={() => setNoCallToggle((v) => !v)}
          >
            울기 없음
          </button>
          <button
            type="button"
            className={`toggle-chip ${autoWinToggle ? 'active' : ''}`}
            onClick={() => setAutoWinToggle((v) => !v)}
          >
            자동 화료
          </button>
          <button
            type="button"
            className={`toggle-chip ${riichiAutoToggle ? 'active' : ''}`}
            onClick={() => setRiichiAutoToggle((v) => !v)}
          >
            리치 후 자동
          </button>
          <button
            type="button"
            className={`toggle-chip ${showShantenHelper ? 'active' : ''}`}
            onClick={() => setShowShantenHelper((v) => !v)}
          >
            샨텐 도움말
          </button>
          <select
            aria-label="CPU 속도"
            className="toggle-chip"
            value={cpuDelayMs}
            onChange={(e) => setCpuDelayMs(Number(e.target.value))}
          >
            <option value={80}>CPU 빠름</option>
            <option value={260}>CPU 보통</option>
            <option value={650}>CPU 느림</option>
          </select>
          <button
            type="button"
            className="btn"
            onClick={() => setMatchState(null)}
          >
            나가기
          </button>
        </div>
      </header>

      <main className="table-layout">
        {/* Opponents: 1 (하가), 2 (대면), 3 (상가) */}
        <section className="opponents-row" aria-label="상대 좌석">
          {([3, 2, 1] as const).map((seatIdx) => {
            const seat = obs.seats[seatIdx];
            const isTurn = obs.turnSeat === seatIdx;
            return (
              <article
                key={seatIdx}
                className={`seat-card ${isTurn ? 'turn-active' : ''}`}
              >
                <div className="seat-header">
                  <div className="seat-badges">
                    <span className="badge">{windToLabelKo(seat.wind)}</span>
                    <strong>{SEAT_NAMES[seatIdx]}</strong>
                    {seat.isDealer && <span className="badge badge-dealer">친</span>}
                    {seat.isRiichi && <span className="badge badge-riichi">리치</span>}
                    {obs.abilityEnabled && seat.characterId !== 'none' && (
                      <span className="badge badge-ability" title={CHARACTERS[seat.characterId].summary}>
                        {formatPublicAbility(
                          seat.characterId,
                          seat.declaredSuit,
                          seat.remainingCharges
                        )}
                      </span>
                    )}
                  </div>
                  <strong>{seat.score.toLocaleString()}점</strong>
                </div>

                <div className="discards-grid" aria-label={`${SEAT_NAMES[seatIdx]} 버림패`}>
                  {seat.discards
                    .filter((d) => d.calledBySeat === null)
                    .map((d, idx) => (
                      <TileView
                        key={idx}
                        tileId={d.tileId}
                        size="sm"
                        isTsumogiri={d.isTsumogiri}
                        isRiichi={d.isRiichi}
                        highlighted={activeHighlightKind === tileIdToKind(d.tileId)}
                        isDora={doraKinds.includes(tileIdToKind(d.tileId))}
                        onHover={setHoveredKind}
                      />
                    ))}
                </div>

                {seat.melds.length > 0 && (
                  <div className="melds-row">
                    {seat.melds.map((m, mIdx) => (
                      <div key={mIdx} className="meld-group">
                        {m.tiles.map((tid, tIdx) => (
                          <TileView
                            key={tIdx}
                            tileId={tid}
                            size="sm"
                            faceDown={m.kind === 'ankan' && (tIdx === 0 || tIdx === 3)}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </section>

        {/* Table Center */}
        <section className="center-table" aria-label="탁 중앙 정보">
          <div className="round-info">
            <span className="round-title">
              {formatRoundTitle(obs.roundWind, obs.roundNumber)}
            </span>
            <span>{obs.honba}본장</span>
            <span>공탁 {obs.kyoutaku}</span>
            <span>남은 패 {obs.remainingWallCount}장</span>
            {obs.discardedTileId !== null && obs.fromSeat !== null && (
              <span className="badge badge-riichi">
                {SEAT_NAMES[obs.fromSeat]} 타패: {tileIdToLabel(obs.discardedTileId)}
              </span>
            )}
          </div>
          <div className="dora-box">
            <span>도라 표시패</span>
            {obs.doraIndicators.map((k, idx) => (
              <TileView key={idx} kind={k} size="sm" onHover={setHoveredKind} />
            ))}
          </div>
        </section>

        {/* My Area (Seat 0) */}
        <section
          className={`my-area ${obs.turnSeat === 0 ? 'turn-active' : ''}`}
          aria-label="내 좌석"
        >
          <div className="seat-header">
            <div className="seat-badges">
              <span className="badge">{windToLabelKo(obs.seats[0].wind)}</span>
              <strong>나</strong>
              {obs.seats[0].isDealer && <span className="badge badge-dealer">친</span>}
              {obs.seats[0].isRiichi && <span className="badge badge-riichi">리치</span>}
              {obs.abilityEnabled && obs.seats[0].characterId !== 'none' && (
                <span
                  className="badge badge-ability"
                  title={CHARACTERS[obs.seats[0].characterId].summary}
                >
                  {formatPublicAbility(
                    obs.seats[0].characterId,
                    obs.seats[0].declaredSuit,
                    obs.seats[0].remainingCharges
                  )}
                </span>
              )}
              {currentWaits.length > 0 && (
                <span className="badge">
                  대기: {currentWaits.map(tileKindToLabel).join(' · ')}
                </span>
              )}
              {showShantenHelper && obs.myHand.length % 3 === 1 && (
                <span className="badge">
                  {(() => {
                    const sh = calculateShanten(
                      obs.myHand.map(tileIdToKind),
                      obs.seats[0].melds.length
                    );
                    return sh === 0 ? '텐파이' : `${sh}샨텐`;
                  })()}
                </span>
              )}
            </div>
            <strong>{obs.seats[0].score.toLocaleString()}점</strong>
          </div>

          {obs.furiten.isFuriten && obs.furiten.reason && (
            <div className="status-banner" role="status">
              <strong>후리텐:</strong> {obs.furiten.reason}
            </div>
          )}

          {riichiMode && (
            <div className="preview-banner" role="status">
              <span>리치 선언할 타패를 고르세요.</span>
              {selectedTileId !== null && selectedRiichiWaits && (
                <span>
                  ({tileIdToLabel(selectedTileId)} 버림 → 대기:{' '}
                  {selectedRiichiWaits.map(tileKindToLabel).join(' · ')})
                </span>
              )}
            </div>
          )}

          {/* My discards & melds */}
          <div className="discards-grid" aria-label="내 버림패">
            {obs.seats[0].discards
              .filter((d) => d.calledBySeat === null)
              .map((d, idx) => (
                <TileView
                  key={idx}
                  tileId={d.tileId}
                  size="sm"
                  isTsumogiri={d.isTsumogiri}
                  isRiichi={d.isRiichi}
                  highlighted={activeHighlightKind === tileIdToKind(d.tileId)}
                  isDora={doraKinds.includes(tileIdToKind(d.tileId))}
                  onHover={setHoveredKind}
                />
              ))}
          </div>

          {obs.seats[0].melds.length > 0 && (
            <div className="melds-row" aria-label="내 부로">
              {obs.seats[0].melds.map((m, mIdx) => (
                <div key={mIdx} className="meld-group">
                  {m.tiles.map((tid, tIdx) => (
                    <TileView
                      key={tIdx}
                      tileId={tid}
                      size="md"
                      faceDown={m.kind === 'ankan' && (tIdx === 0 || tIdx === 3)}
                    />
                  ))}
                </div>
              ))}
            </div>
          )}

          {/* My closed hand */}
          <div className="hand-row" aria-label="내 손패">
            {displayHand.map((tileId, idx) => {
              const kind = tileIdToKind(tileId);
              const isDiscardable = obs.legalActions.some(
                (a) => a.type === 'discard' && a.tileId === tileId && a.riichi === riichiMode
              );
              const isDrawn = obs.drawnTileId === tileId && idx === displayHand.length - 1;
              return (
                <TileView
                  key={tileId}
                  tileId={tileId}
                  size="lg"
                  interactive
                  disabled={!isDiscardable}
                  selected={selectedTileId === tileId}
                  highlighted={activeHighlightKind === kind}
                  isDrawn={isDrawn}
                  isDora={doraKinds.includes(kind)}
                  onClick={() => handleTileClick(tileId)}
                  onHover={setHoveredKind}
                />
              );
            })}
          </div>

          {/* Action bar */}
          <div className="action-bar" aria-label="가능한 행동">
            {selectedTileId !== null && obs.phaseType === 'discard' && obs.turnSeat === 0 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const act = obs.legalActions.find(
                    (a) =>
                      a.type === 'discard' &&
                      a.tileId === selectedTileId &&
                      a.riichi === riichiMode
                  );
                  if (act) dispatchHumanAction(act);
                }}
              >
                {riichiMode
                  ? `${tileIdToLabel(selectedTileId)} 버리고 리치`
                  : `${tileIdToLabel(selectedTileId)} 버리기`}
              </button>
            )}

            {riichiDiscardCandidates.size > 0 && obs.phaseType === 'discard' && (
              <button
                type="button"
                className={`btn ${riichiMode ? 'btn-danger' : 'btn-primary'}`}
                onClick={() => {
                  setRiichiMode((v) => !v);
                  setSelectedTileId(null);
                }}
              >
                {riichiMode ? '리치 취소' : '리치'}
              </button>
            )}

            {callActions.map((act, idx) => {
              let label = '';
              let cls = 'btn';
              if (act.type === 'tsumo') {
                label = '쯔모!';
                cls = 'btn btn-primary';
              } else if (act.type === 'ron') {
                label = '론!';
                cls = 'btn btn-primary';
              } else if (act.type === 'chi') {
                label = `치 (${tileIdToLabel(act.tiles[0])}·${tileIdToLabel(act.tiles[1])})`;
                cls = 'btn btn-primary';
              } else if (act.type === 'pon') {
                label = `퐁 (${tileIdToLabel(act.tiles[0])}·${tileIdToLabel(act.tiles[1])})`;
                cls = 'btn btn-primary';
              } else if (act.type === 'minkan') {
                label = '깡';
                cls = 'btn btn-primary';
              } else if (act.type === 'ankan') {
                label = `안깡 (${tileKindToLabel(act.kind)})`;
              } else if (act.type === 'kakan') {
                label = `가깡 (${tileIdToLabel(act.tileId)})`;
              } else if (act.type === 'kyuushu') {
                label = '구종구패 유국';
              } else if (act.type === 'declare_suit') {
                label = `${formatSuitKo(act.suit)} 선언`;
                cls = 'btn btn-primary';
              } else if (act.type === 'pass') {
                label = '넘기기';
              }
              return (
                <button
                  key={`${act.type}-${idx}`}
                  type="button"
                  className={cls}
                  onClick={() => dispatchHumanAction(act)}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </section>
      </main>

      {/* Round Result Modal */}
      {obs.roundResult && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="국 정산 결과">
          <div className="modal-card">
            <h2>
              {obs.roundResult.kind === 'tsumo' && `${SEAT_NAMES[obs.roundResult.winnerSeat]} 쯔모 화료`}
              {obs.roundResult.kind === 'ron' &&
                `${obs.roundResult.winners.map((w) => SEAT_NAMES[w.seat]).join(', ')} 론 화료`}
              {obs.roundResult.kind === 'exhaustive_draw' && '황패유국'}
              {obs.roundResult.kind === 'abortive_draw' &&
                `도중유국 (${obs.roundResult.reasonLabel})`}
            </h2>

            {obs.roundResult.kind === 'tsumo' && (
              <div>
                <ul className="yaku-list">
                  {obs.roundResult.scoreResult.yaku.map((y) => (
                    <li key={y.id} className="yaku-item">
                      <span>{y.name}</span>
                      <span>{y.yakuman > 0 ? `${y.yakuman}배 역만` : `${y.han}판`}</span>
                    </li>
                  ))}
                  {obs.roundResult.scoreResult.dora > 0 && (
                    <li className="yaku-item">
                      <span>도라</span>
                      <span>{obs.roundResult.scoreResult.dora}판</span>
                    </li>
                  )}
                  {obs.roundResult.scoreResult.redDora > 0 && (
                    <li className="yaku-item">
                      <span>적도라</span>
                      <span>{obs.roundResult.scoreResult.redDora}판</span>
                    </li>
                  )}
                  {obs.roundResult.scoreResult.uraDora > 0 && (
                    <li className="yaku-item">
                      <span>우라도라</span>
                      <span>{obs.roundResult.scoreResult.uraDora}판</span>
                    </li>
                  )}
                </ul>
                <p>
                  <strong>
                    {obs.roundResult.scoreResult.yakumanCount > 0
                      ? obs.roundResult.scoreResult.limitLabel
                      : `${obs.roundResult.scoreResult.han}판 ${obs.roundResult.scoreResult.fu}부${
                          obs.roundResult.scoreResult.limitLabel
                            ? ` (${obs.roundResult.scoreResult.limitLabel})`
                            : ''
                        }`}
                  </strong>{' '}
                  · 합계 +{obs.roundResult.scoreDeltas[obs.roundResult.winnerSeat].toLocaleString()}점
                </p>
              </div>
            )}

            {obs.roundResult.kind === 'ron' &&
              obs.roundResult.winners.map((w) => (
                <div key={w.seat}>
                  <h3>{SEAT_NAMES[w.seat]}</h3>
                  <ul className="yaku-list">
                    {w.scoreResult.yaku.map((y) => (
                      <li key={y.id} className="yaku-item">
                        <span>{y.name}</span>
                        <span>{y.yakuman > 0 ? `${y.yakuman}배 역만` : `${y.han}판`}</span>
                      </li>
                    ))}
                    {w.scoreResult.dora > 0 && (
                      <li className="yaku-item">
                        <span>도라</span>
                        <span>{w.scoreResult.dora}판</span>
                      </li>
                    )}
                    {w.scoreResult.redDora > 0 && (
                      <li className="yaku-item">
                        <span>적도라</span>
                        <span>{w.scoreResult.redDora}판</span>
                      </li>
                    )}
                    {w.scoreResult.uraDora > 0 && (
                      <li className="yaku-item">
                        <span>우라도라</span>
                        <span>{w.scoreResult.uraDora}판</span>
                      </li>
                    )}
                  </ul>
                  <p>
                    <strong>
                      {w.scoreResult.yakumanCount > 0
                        ? w.scoreResult.limitLabel
                        : `${w.scoreResult.han}판 ${w.scoreResult.fu}부${
                            w.scoreResult.limitLabel ? ` (${w.scoreResult.limitLabel})` : ''
                          }`}
                    </strong>{' '}
                    · +{w.scoreDelta.toLocaleString()}점
                  </p>
                </div>
              ))}

            {obs.roundResult.kind === 'exhaustive_draw' && (
              <p>
                텐파이:{' '}
                {obs.roundResult.tenpaiSeats.length === 0
                  ? '없음'
                  : obs.roundResult.tenpaiSeats.map((s) => SEAT_NAMES[s]).join(', ')}
              </p>
            )}

            <table className="score-table">
              <thead>
                <tr>
                  <th>좌석</th>
                  <th>현재 점수</th>
                  <th>변동</th>
                </tr>
              </thead>
              <tbody>
                {obs.seats.map((s) => {
                  const delta = obs.roundResult?.scoreDeltas[s.seat] ?? 0;
                  return (
                    <tr key={s.seat}>
                      <td>{SEAT_NAMES[s.seat]}</td>
                      <td>{s.score.toLocaleString()}점</td>
                      <td>
                        {delta > 0 ? `+${delta.toLocaleString()}` : delta.toLocaleString()}점
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => dispatchHumanAction({ type: 'next_round' })}
            >
              {obs.roundResult.matchEnds ? '최종 결과 보기' : '다음 국'}
            </button>
          </div>
        </div>
      )}

      {/* Match Result Modal */}
      {obs.matchResult && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="최종 순위">
          <div className="modal-card">
            <h2>대국 종료 · 최종 순위</h2>
            <table className="score-table">
              <thead>
                <tr>
                  <th>순위</th>
                  <th>좌석</th>
                  <th>소지점</th>
                  <th>최종 포인트</th>
                </tr>
              </thead>
              <tbody>
                {obs.matchResult.rankings.map((r) => (
                  <tr key={r.seat}>
                    <td>{r.rank}위</td>
                    <td>{SEAT_NAMES[r.seat]}</td>
                    <td>{r.rawScore.toLocaleString()}점</td>
                    <td>{r.finalPoints > 0 ? `+${r.finalPoints}` : r.finalPoints}pt</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {obs.abilityEnabled && matchState.abilityLogs.length > 0 && (
              <div style={{ margin: '12px 0' }}>
                <h3 style={{ marginBottom: 6 }}>능력 발동 복기</h3>
                <table className="score-table">
                  <thead>
                    <tr>
                      <th>좌석</th>
                      <th>캐릭터</th>
                      <th>대상 쯔모</th>
                      <th>적중</th>
                      <th>실제 교환</th>
                    </tr>
                  </thead>
                  <tbody>
                    {([0, 1, 2, 3] as const).map((sIdx) => {
                      const logs = matchState.abilityLogs.filter((l) => l.seat === sIdx);
                      const charId = obs.seats[sIdx].characterId;
                      return (
                        <tr key={sIdx}>
                          <td>{SEAT_NAMES[sIdx]}</td>
                          <td>{CHARACTERS[charId].name}</td>
                          <td>{logs.length}회</td>
                          <td>{logs.filter((l) => l.hit).length}회</td>
                          <td>{logs.filter((l) => l.swapped).length}회</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="action-bar">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => startNewMatch(mode, abilityEnabled, characters)}
              >
                새 대국 시작
              </button>
              {matchState.roundHistory.length > 0 && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => setShowReplay(true)}
                >
                  패보 복기
                </button>
              )}
              <button
                type="button"
                className="btn"
                onClick={() => setMatchState(null)}
              >
                처음 화면으로
              </button>
            </div>
          </div>
        </div>
      )}

      {showReplay && (
        <ReplayModal finalState={matchState} onClose={() => setShowReplay(false)} />
      )}
    </div>
  );
}

export default App;
