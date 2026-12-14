import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import { playSoundEffect } from './audio/sound-effects';
import { MeldView } from './components/MeldView';
import { ReplayModal } from './components/ReplayModal';
import { RuleGuideModal } from './components/RuleGuideModal';
import { TileView } from './components/TileView';
import { chooseCpuAction } from './cpu/cpu';
import {
  advanceTeamRelayLeg,
  analyzeCallActionGuidance,
  analyzeHandGuidance,
  getCharacterPlan,
  listPlayableCharacters,
  createMatch,
  createPrng,
  createTeamRelay,
  doraFromIndicator,
  getWaits,
  observeMatch,
  replayMatch,
  stepMatch,
  stepTeamRelay,
  tileIdToKind,
  tileIdToLabel,
  tileKindToLabel,
  windToLabelKo,
  type CharacterId,
  type MatchMode,
  type MatchState,
  type Meld,
  type PlayerAction,
  type PrngState,
  type SeatObservation,
  type TeamRelayState,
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

const PLAYABLE_CHARACTERS = listPlayableCharacters();
const ABILITY_CHARS: readonly CharacterId[] = PLAYABLE_CHARACTERS.map((c) => c.id);

function getCharacterMeta(charId: CharacterId): { readonly name: string; readonly summary: string } {
  const plan = getCharacterPlan(charId);
  return {
    name: plan?.name ?? charId,
    summary: plan?.summary ?? '',
  };
}

function formatSuitKo(suit: 'm' | 'p' | 's'): string {
  return suit === 'm' ? '만수' : suit === 'p' ? '통수' : '삭수';
}

function formatPublicAbility(seat: SeatObservation['seats'][number]): string {
  const name = getCharacterMeta(seat.characterId).name;
  const tags: string[] = [];
  if (seat.copiedCharacterId !== null) {
    tags.push(`복사: ${getCharacterMeta(seat.copiedCharacterId).name}`);
  }
  if (seat.declaredSuit !== null) {
    tags.push(`${formatSuitKo(seat.declaredSuit)}(${seat.remainingCharges ?? 0}회)`);
  }
  if (seat.awakenedRemainingHands > 0) {
    tags.push(`각성 ${seat.awakenedRemainingHands}국`);
  }
  if (seat.tabooBroken) {
    tags.push('금기 깨짐');
  }
  if (seat.counterAttackActive) {
    tags.push('반격 대기');
  }
  if (seat.postCallBoostActive) {
    tags.push('부로 강화');
  }
  if (seat.targetingLeader) {
    tags.push('선두 조준');
  }
  if (seat.teruChainCount > 0) {
    tags.push(`연쇄 ${seat.teruChainCount}`);
  }
  if (seat.takamiSeedCount > 0) {
    tags.push(`씨앗 ${seat.takamiSeedCount}종`);
  }
  if (seat.sealedThisRound) {
    tags.push('봉인됨');
  }
  if (seat.haiteiReserved) {
    tags.push('해저 예약');
  }
  if (seat.teamReservationActive) {
    tags.push('릴레이 예약');
  }
  return tags.length > 0 ? `${name} · ${tags.join(' · ')}` : name;
}

function buildPreviewMeld(obs: SeatObservation, act: PlayerAction): Meld | null {
  const fromRel =
    obs.fromSeat !== null ? (((obs.fromSeat - obs.mySeat + 4) % 4) as 1 | 2 | 3) : 3;

  if (act.type === 'chi' && obs.discardedTileId !== null) {
    const tiles = [obs.discardedTileId, act.tiles[0], act.tiles[1]] as [
      TileId,
      TileId,
      TileId,
    ];
    return {
      kind: 'chi',
      tiles,
      calledTileId: obs.discardedTileId,
      fromRelative: 3,
    };
  }
  if (act.type === 'pon' && obs.discardedTileId !== null) {
    return {
      kind: 'pon',
      tiles: [obs.discardedTileId, act.tiles[0], act.tiles[1]],
      calledTileId: obs.discardedTileId,
      fromRelative: fromRel,
    };
  }
  if (act.type === 'minkan' && obs.discardedTileId !== null) {
    const calledKind = tileIdToKind(obs.discardedTileId);
    const matching = obs.myHand.filter((id) => tileIdToKind(id) === calledKind);
    if (matching.length >= 3) {
      return {
        kind: 'minkan',
        tiles: [obs.discardedTileId, matching[0]!, matching[1]!, matching[2]!],
        calledTileId: obs.discardedTileId,
        fromRelative: fromRel,
      };
    }
  }
  if (act.type === 'ankan') {
    const matching = obs.myHand.filter((id) => tileIdToKind(id) === act.kind);
    if (matching.length === 4) {
      return {
        kind: 'ankan',
        tiles: [matching[0]!, matching[1]!, matching[2]!, matching[3]!],
      };
    }
  }
  if (act.type === 'kakan') {
    const ponMeld = obs.seats[obs.mySeat].melds.find(
      (m) => m.kind === 'pon' && tileIdToKind(m.calledTileId) === tileIdToKind(act.tileId)
    );
    if (ponMeld && ponMeld.kind === 'pon') {
      return {
        kind: 'kakan',
        tiles: [ponMeld.tiles[0], ponMeld.tiles[1], ponMeld.tiles[2], act.tileId],
        calledTileId: ponMeld.calledTileId,
        addedTileId: act.tileId,
        fromRelative: ponMeld.fromRelative,
      };
    }
  }
  return null;
}

export function App(): ReactElement {
  const [mode, setMode] = useState<MatchMode>('east');
  const [abilityEnabled, setAbilityEnabled] = useState(false);
  const [characters, setCharacters] = useState<
    readonly [CharacterId, CharacterId, CharacterId, CharacterId]
  >(['collector', 'painter', 'twins', 'sentinel']);
  const [matchState, setMatchState] = useState<MatchState | null>(null);
  const [relayState, setRelayState] = useState<TeamRelayState | null>(null);
  const [cpuPrng, setCpuPrng] = useState<PrngState>(() => createPrng(12345));
  const [savedRecord, setSavedRecord] = useState<SavedMatchRecord | null>(() =>
    loadActiveMatch()
  );
  const [showReplay, setShowReplay] = useState(false);
  const [showRuleGuide, setShowRuleGuide] = useState(false);
  const [beginnerGuide, setBeginnerGuide] = useState(true);
  const [oneClickDiscard, setOneClickDiscard] = useState(true);
  const [tileAssistLabels, setTileAssistLabels] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [selectedTileId, setSelectedTileId] = useState<TileId | null>(null);
  const [dangerConfirmedTileId, setDangerConfirmedTileId] = useState<TileId | null>(null);
  const [riichiMode, setRiichiMode] = useState(false);
  const [hoveredKind, setHoveredKind] = useState<TileKind | null>(null);
  const [hoveredTileId, setHoveredTileId] = useState<TileId | null>(null);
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
    setRelayState(null);
    setMatchState(fresh);
    setCpuPrng(freshCpuPrng);
    setShowReplay(false);
    setSelectedTileId(null);
    setRiichiMode(false);
    saveActiveMatch({
      config: {
        ...fresh.config,
        catalogSnapshot: fresh.catalogSnapshot,
      },
      actionLog: [],
      cpuPrng: freshCpuPrng,
      savedAt: new Date().toISOString(),
    });
    setSavedRecord(loadActiveMatch());
  }, []);

  const startNewTeamRelay = useCallback(
    (selectedMode: MatchMode) => {
      const seed = Math.floor(Date.now() % 1000000000) || 20261214;
      const relay = createTeamRelay({
        seed,
        legMode: selectedMode,
        abilityEnabled: true,
        startingTeamScore: 100000,
        teams: [
          { name: '신도지 (나)', roster: ['c31_mairu', 'c32_himeko'] },
          { name: '아치가', roster: ['c18_shizuno', 'c20_kuro'] },
          { name: '시라이토다이', roster: ['c33_teru', 'c37_awai'] },
          { name: '센리야마', roster: ['c23_ryuka', 'c24_toki'] },
        ],
      });
      const freshCpuPrng = createPrng((seed ^ 0x517cc1b7) >>> 0);
      setRelayState(relay);
      setMatchState(relay.currentMatch);
      setCpuPrng(freshCpuPrng);
      setShowReplay(false);
      setSelectedTileId(null);
      setRiichiMode(false);
    },
    []
  );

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

  const dispatchHumanAction = useCallback(
    (action: PlayerAction) => {
      if (action.type === 'discard') {
        playSoundEffect(action.riichi ? 'riichi' : 'discard', soundEnabled);
      } else if (
        action.type === 'chi' ||
        action.type === 'pon' ||
        action.type === 'minkan' ||
        action.type === 'ankan' ||
        action.type === 'kakan'
      ) {
        playSoundEffect('call', soundEnabled);
      } else if (action.type === 'tsumo' || action.type === 'ron') {
        playSoundEffect('win', soundEnabled);
      } else if (action.type === 'next_round') {
        playSoundEffect('draw', soundEnabled);
      }
      if (relayState !== null) {
        const relayRes = stepTeamRelay(relayState, 0, action);
        if (relayRes.ok) {
          setRelayState(relayRes.state);
          setMatchState(relayRes.state.currentMatch);
        }
      } else {
        setMatchState((prev) => {
          if (!prev) return prev;
          const res = stepMatch(prev, 0, action);
          if (!res.ok) return prev;
          return res.state;
        });
      }
      setSelectedTileId(null);
      setHoveredTileId(null);
      setHoveredKind(null);
      setRiichiMode(false);
    },
    [soundEnabled, relayState]
  );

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
      let currentPrng = cpuPrng;
      const curMatch = relayState ? relayState.currentMatch : matchState;
      if (!curMatch) return;
      for (const s of [1, 2, 3] as const) {
        const cpuObs = observeMatch(curMatch, s);
        if (cpuObs.legalActions.length > 0) {
          const { action, nextPrng } = chooseCpuAction(cpuObs, currentPrng, {
            level: 'standard',
          });
          currentPrng = nextPrng;
          if (relayState) {
            const relayRes = stepTeamRelay(relayState, s, action);
            if (relayRes.ok) {
              if (action.type === 'discard') {
                playSoundEffect(action.riichi ? 'riichi' : 'discard', soundEnabled);
              } else if (
                action.type === 'chi' ||
                action.type === 'pon' ||
                action.type === 'minkan' ||
                action.type === 'ankan' ||
                action.type === 'kakan'
              ) {
                playSoundEffect('call', soundEnabled);
              } else if (action.type === 'tsumo' || action.type === 'ron') {
                playSoundEffect('win', soundEnabled);
              }
              setCpuPrng(currentPrng);
              setRelayState(relayRes.state);
              setMatchState(relayRes.state.currentMatch);
            }
          } else {
            const res = stepMatch(curMatch, s, action);
            if (res.ok) {
              if (action.type === 'discard') {
                playSoundEffect(action.riichi ? 'riichi' : 'discard', soundEnabled);
              } else if (
                action.type === 'chi' ||
                action.type === 'pon' ||
                action.type === 'minkan' ||
                action.type === 'ankan' ||
                action.type === 'kakan'
              ) {
                playSoundEffect('call', soundEnabled);
              } else if (action.type === 'tsumo' || action.type === 'ron') {
                playSoundEffect('win', soundEnabled);
              }
              setCpuPrng(currentPrng);
              setMatchState(res.state);
            }
          }
          break;
        }
      }
    }, cpuDelayMs);

    return () => clearTimeout(timer);
  }, [
    matchState,
    relayState,
    obs,
    cpuPrng,
    cpuDelayMs,
    noCallToggle,
    autoWinToggle,
    riichiAutoToggle,
    soundEnabled,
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

  const handGuidance = useMemo(
    () => (obs && beginnerGuide ? analyzeHandGuidance(obs, riichiMode) : null),
    [obs, beginnerGuide, riichiMode]
  );

  const observedDangerMap = useMemo(() => {
    const map = new Map<TileKind, number[]>();
    const list = obs?.abilityObservation?.dangerTileKindsBySeat;
    if (!list) return map;
    for (const entry of list) {
      for (const k of entry.dangerousKinds) {
        const cur = map.get(k) ?? [];
        if (!cur.includes(entry.seat)) cur.push(entry.seat);
        map.set(k, cur);
      }
    }
    return map;
  }, [obs]);

  const handleTileClick = useCallback(
    (tileId: TileId) => {
      if (!obs || obs.phaseType !== 'discard' || obs.turnSeat !== 0) return;
      const targetAction = obs.legalActions.find(
        (a) => a.type === 'discard' && a.tileId === tileId && a.riichi === riichiMode
      );
      if (!targetAction) return;

      const dangerSeats = observedDangerMap.get(tileIdToKind(tileId));
      if (dangerSeats && dangerSeats.length > 0 && dangerConfirmedTileId !== tileId) {
        setDangerConfirmedTileId(tileId);
        setSelectedTileId(tileId);
        return;
      }

      if (oneClickDiscard || selectedTileId === tileId) {
        setDangerConfirmedTileId(null);
        dispatchHumanAction(targetAction);
      } else {
        setSelectedTileId(tileId);
      }
    },
    [
      obs,
      riichiMode,
      oneClickDiscard,
      selectedTileId,
      dangerConfirmedTileId,
      observedDangerMap,
      dispatchHumanAction,
    ]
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
              <span className="option-label">내 캐릭터 선택 ({ABILITY_CHARS.length}명 · 중복 가능)</span>
              <div
                className="mode-buttons"
                style={{
                  marginBottom: 10,
                  maxHeight: 160,
                  overflowY: 'auto',
                  paddingRight: 4,
                }}
              >
                {ABILITY_CHARS.map((cid) => (
                  <button
                    key={cid}
                    type="button"
                    className={`btn ${characters[0] === cid ? 'btn-primary' : ''}`}
                    onClick={() =>
                      setCharacters([cid, characters[1], characters[2], characters[3]])
                    }
                  >
                    {getCharacterMeta(cid).name}
                  </button>
                ))}
              </div>
              <p className="start-subtitle" style={{ marginBottom: 8, fontSize: '0.86rem' }}>
                <strong>{getCharacterMeta(characters[0]).name}:</strong>{' '}
                {getCharacterMeta(characters[0]).summary}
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
            <button
              type="button"
              className="btn"
              onClick={() => startNewTeamRelay(mode)}
            >
              단체전 릴레이 (마이루·히메코)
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
            <button
              type="button"
              className="btn"
              onClick={() => setShowRuleGuide(true)}
            >
              역·규칙 도움말
            </button>
          </div>
        </main>
        {showRuleGuide && <RuleGuideModal onClose={() => setShowRuleGuide(false)} />}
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

  const previewTileId = hoveredTileId ?? selectedTileId;
  const activeDiscardGuide =
    handGuidance && previewTileId !== null
      ? handGuidance.discardGuides.get(previewTileId) ?? null
      : null;

  const totalWallStacks = Math.ceil((obs.remainingWallCount + 14) / 2);
  const topWallStacks = Math.min(14, totalWallStacks);
  const rightWallStacks = Math.min(11, Math.max(0, totalWallStacks - 14));
  const bottomWallStacks = Math.min(11, Math.max(0, totalWallStacks - 25));
  const leftWallStacks = Math.min(11, Math.max(0, totalWallStacks - 36));

  const renderWallStrip = (
    activeCount: number,
    maxCount: number,
    label: string,
    orientation: 'h' | 'v',
    deadWallDora?: readonly TileKind[]
  ) => (
    <div
      className={orientation === 'h' ? 'wall-strip-h' : 'wall-strip-v'}
      aria-label={label}
      title={`${label} (${activeCount * 2}장)`}
    >
      {deadWallDora && deadWallDora.length > 0 && (
        <span className="wall-dora-slot" title="왕패 도라 표시패">
          {deadWallDora.map((k, idx) => (
            <TileView key={idx} kind={k} size="xs" onHover={setHoveredKind} />
          ))}
        </span>
      )}
      {Array.from({ length: maxCount }).map((_, idx) => (
        <span
          key={idx}
          className={
            idx < activeCount
              ? orientation === 'h'
                ? 'wall-stack-h'
                : 'wall-stack-v'
              : orientation === 'h'
                ? 'wall-stack-empty-h'
                : 'wall-stack-empty-v'
          }
        />
      ))}
    </div>
  );

  const renderDiscardRiver = (seatIdx: 0 | 1 | 2 | 3, rotatedClass: string) => {
    const seat = obs.seats[seatIdx];
    const riverLabel = seatIdx === 0 ? '내 버림패' : `${SEAT_NAMES[seatIdx]} 버림패`;
    return (
      <div className={rotatedClass}>
        <div className="discards-grid" aria-label={riverLabel}>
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
      </div>
    );
  };

  const renderOpponentArea = (
    seatIdx: 1 | 2 | 3,
    areaClass: string,
    vertical: boolean
  ) => {
    const seat = obs.seats[seatIdx];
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
            <span className="badge badge-ability" title={getCharacterMeta(seat.characterId).summary}>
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
        </div>

        <div
          className={vertical ? 'standing-hand-v' : 'standing-hand-h'}
          aria-label={`${SEAT_NAMES[seatIdx]} 손패 (${seat.handCount}장)`}
        >
          {Array.from({ length: seat.handCount }).map((_, idx) =>
            vertical ? (
              <span key={idx} className="side-tile-back" aria-hidden="true" />
            ) : (
              <TileView key={idx} faceDown size="xs" />
            )
          )}
        </div>

        {seat.melds.length > 0 && (
          <div className="melds-row" aria-label={`${SEAT_NAMES[seatIdx]} 부로`}>
            {seat.melds.map((m, mIdx) => (
              <MeldView
                key={mIdx}
                meld={m}
                size="xs"
                doraIndicators={obs.doraIndicators}
                onHover={setHoveredKind}
              />
            ))}
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="app-shell">
      <header className="top-bar">
        <span className="brand-title">
          프로젝트: 쯔모 · {obs.abilityEnabled ? '능력전' : '일반전'}
        </span>
        <div className="toolbar-controls">
          <button
            type="button"
            className={`toggle-chip ${oneClickDiscard ? 'active' : ''}`}
            onClick={() => setOneClickDiscard((v) => !v)}
          >
            원클릭 타패
          </button>
          <button
            type="button"
            className={`toggle-chip ${beginnerGuide ? 'active' : ''}`}
            onClick={() => setBeginnerGuide((v) => !v)}
          >
            초보자 가이드
          </button>
          <button
            type="button"
            className={`toggle-chip ${tileAssistLabels ? 'active' : ''}`}
            onClick={() => setTileAssistLabels((v) => !v)}
          >
            패 이름 표기
          </button>
          <button
            type="button"
            className={`toggle-chip ${soundEnabled ? 'active' : ''}`}
            onClick={() => {
              setSoundEnabled((v) => {
                const next = !v;
                if (next) playSoundEffect('click', true);
                return next;
              });
            }}
          >
            효과음
          </button>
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
            className="toggle-chip"
            onClick={() => setShowRuleGuide(true)}
          >
            역·규칙 도움말
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setMatchState(null)}
          >
            나가기
          </button>
        </div>
      </header>

      <main className="table-stage">
        {/* Realistic 4-seat Mahjong Table */}
        <section className="mahjong-board" aria-label="마작 탁">
          {renderOpponentArea(2, 'opp-top', false)}
          {renderOpponentArea(3, 'opp-left', true)}
          {renderOpponentArea(1, 'opp-right', true)}

          <div className="table-center-arena">
            {/* Top River + Top Wall & Dead Wall Dora (대면) */}
            <div className="river-zone river-zone-top">
              {renderWallStrip(topWallStacks, 12, '상단 패산 및 왕패', 'h', obs.doraIndicators)}
              {renderDiscardRiver(2, 'river-rotated-top')}
              {obs.seats[2].isRiichi && <span className="riichi-stick" aria-hidden="true" />}
            </div>

            {/* Left River + Left Wall (상가) */}
            <div className="river-zone river-zone-left">
              {renderWallStrip(leftWallStacks, 11, '좌측 패산', 'v')}
              <div className="river-side-wrap">
                {renderDiscardRiver(3, 'river-rotated-left')}
              </div>
            </div>

            {/* Digital Mahjong Center Compass */}
            <section className="center-compass" aria-label="탁 중앙 정보">
              <div className="compass-seats">
                <span className={`cseat cseat-top ${obs.turnSeat === 2 ? 'active' : ''}`}>
                  {windToLabelKo(obs.seats[2].wind)} {obs.seats[2].score.toLocaleString()}
                </span>
                <span className={`cseat cseat-left ${obs.turnSeat === 3 ? 'active' : ''}`}>
                  {windToLabelKo(obs.seats[3].wind)} {obs.seats[3].score.toLocaleString()}
                </span>
                <div className="compass-core">
                  <div className="round-title">
                    {formatRoundTitle(obs.roundWind, obs.roundNumber)}
                  </div>
                  <div className="round-sub">
                    {obs.honba}본장 · 공탁 {obs.kyoutaku} · 잔여 {obs.remainingWallCount}장
                  </div>
                </div>
                <span className={`cseat cseat-right ${obs.turnSeat === 1 ? 'active' : ''}`}>
                  {windToLabelKo(obs.seats[1].wind)} {obs.seats[1].score.toLocaleString()}
                </span>
                <span className={`cseat cseat-bottom ${obs.turnSeat === 0 ? 'active' : ''}`}>
                  {windToLabelKo(obs.seats[0].wind)} {obs.seats[0].score.toLocaleString()}
                </span>
              </div>

              <div className="dora-box">
                <span>도라</span>
                {obs.doraIndicators.map((k, idx) => (
                  <TileView key={idx} kind={k} size="xs" onHover={setHoveredKind} />
                ))}
                {beginnerGuide && doraKinds.length > 0 && (
                  <span className="dora-actual-hint">
                    → {doraKinds.map(tileKindToLabel).join(' · ')}
                  </span>
                )}
              </div>

              {obs.discardedTileId !== null && obs.fromSeat !== null && (
                <div className="latest-discard-callout" role="status">
                  <span>{SEAT_NAMES[obs.fromSeat]}</span>
                  <TileView tileId={obs.discardedTileId} size="xs" onHover={setHoveredKind} />
                  <strong>{tileIdToLabel(obs.discardedTileId)}</strong>
                </div>
              )}
            </section>

            {/* Right River + Right Wall (하가) */}
            <div className="river-zone river-zone-right">
              <div className="river-side-wrap">
                {renderDiscardRiver(1, 'river-rotated-right')}
              </div>
              {renderWallStrip(rightWallStacks, 11, '우측 패산', 'v')}
            </div>

            {/* Bottom River + Bottom Wall (나) */}
            <div className="river-zone river-zone-bottom">
              {obs.seats[0].isRiichi && <span className="riichi-stick" aria-hidden="true" />}
              {renderDiscardRiver(0, '')}
              {renderWallStrip(bottomWallStacks, 11, '내 앞 패산', 'h')}
            </div>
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
              {obs.seats[0].isRiichi && (
                <>
                  <span className="badge badge-riichi">리치</span>
                  <span className="riichi-stick" title="리치봉 1,000점" aria-hidden="true" />
                </>
              )}
              {obs.abilityEnabled && obs.seats[0].characterId !== 'none' && (
                <span
                  className="badge badge-ability"
                  title={getCharacterMeta(obs.seats[0].characterId).summary}
                >
                  {formatPublicAbility(obs.seats[0])}
                </span>
              )}
              {currentWaits.length > 0 && (
                <span className="badge badge-positive">
                  대기: {currentWaits.map(tileKindToLabel).join(' · ')}
                </span>
              )}
              {obs.abilityObservation?.futureDraws && obs.abilityObservation.futureDraws.kinds.length > 0 && (
                <span className="badge badge-ability" title="부로·깡·간섭이 없으면 들어올 다음 쯔모 예측">
                  예지(조건부): {obs.abilityObservation.futureDraws.kinds.map(tileKindToLabel).join(' → ')}
                </span>
              )}
              {obs.abilityObservation?.targetGoal && (
                <span className="badge badge-ability">
                  목표: {obs.abilityObservation.targetGoal.name} (필요:{' '}
                  {obs.abilityObservation.targetGoal.missingKinds.slice(0, 6).map(tileKindToLabel).join('·') || '완성'})
                </span>
              )}
              {obs.legalActions.some((a) => a.type === 'abandon_goal') && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => dispatchHumanAction({ type: 'abandon_goal' })}
                >
                  목표 포기
                </button>
              )}
              {dangerConfirmedTileId !== null && (
                <span className="badge badge-riichi" role="alert">
                  위험패 경고: 상대의 론 패일 수 있습니다. 한 번 더 클릭하면 버립니다.
                </span>
              )}
              {beginnerGuide && handGuidance && (
                <span className="badge">
                  {handGuidance.currentShanten <= 0
                    ? '텐파이 (1장 남음)'
                    : `${handGuidance.currentShanten}샨텐`}
                </span>
              )}
              {beginnerGuide && handGuidance && handGuidance.doraCount > 0 && (
                <span className="badge badge-riichi">도라 {handGuidance.doraCount}장</span>
              )}
            </div>
            <span className="seat-score">{obs.seats[0].score.toLocaleString()}점</span>
          </div>

          {obs.furiten.isFuriten && obs.furiten.reason && (
            <div className="status-banner" role="status">
              <strong>후리텐:</strong> {obs.furiten.reason}
            </div>
          )}

          {riichiMode && (
            <div className="preview-banner" role="status">
              <span>리치 선언할 타패를 고르세요. (가능한 패만 활성화됩니다)</span>
              {selectedTileId !== null && selectedRiichiWaits && (
                <span>
                  ({tileIdToLabel(selectedTileId)} 버림 → 대기:{' '}
                  {selectedRiichiWaits.map(tileKindToLabel).join(' · ')})
                </span>
              )}
            </div>
          )}

          {/* Beginner Discard / Wait Preview Bar */}
          {beginnerGuide && obs.phaseType === 'discard' && obs.turnSeat === 0 && (
            <div className="discard-guide-bar" role="status" aria-label="버림패 도움말">
              {activeDiscardGuide ? (
                <>
                  <div className="discard-guide-main">
                    <strong>{tileIdToLabel(activeDiscardGuide.tileId)} 버림 시:</strong>
                    {activeDiscardGuide.nextShanten === 0 ? (
                      <>
                        <span className="badge badge-positive">텐파이!</span>
                        {activeDiscardGuide.waitDetails.map((w) => (
                          <span
                            key={w.kind}
                            className={`wait-chip ${!w.hasYaku ? 'wait-chip-noyaku' : ''}`}
                          >
                            <TileView kind={w.kind} size="sm" />
                            <span>
                              {tileKindToLabel(w.kind)} ({w.remaining}장)
                              {!w.hasYaku && ' · 역 없음'}
                              {w.hasYaku && !w.ronHasYaku && ' · 쯔모만'}
                            </span>
                          </span>
                        ))}
                        <span>총 {activeDiscardGuide.totalRemaining}장 남음</span>
                      </>
                    ) : (
                      <>
                        <span className="badge">{activeDiscardGuide.nextShanten}샨텐</span>
                        <span>
                          유효패 {activeDiscardGuide.totalRemaining}장
                          {activeDiscardGuide.ukeireKinds.length > 0 &&
                            ` (${activeDiscardGuide.ukeireKinds
                              .slice(0, 5)
                              .map((u) => `${tileKindToLabel(u.kind)}·${u.remaining}`)
                              .join(', ')})`}
                        </span>
                      </>
                    )}
                    {activeDiscardGuide.isRecommended && (
                      <span className="badge badge-positive">효율 추천</span>
                    )}
                  </div>
                  {activeDiscardGuide.dangerReason && (
                    <span
                      className={`badge ${
                        activeDiscardGuide.dangerLevel === 'safe'
                          ? 'badge-positive'
                          : activeDiscardGuide.dangerLevel === 'danger'
                            ? 'badge-dealer'
                            : 'badge-caution'
                      }`}
                    >
                      {activeDiscardGuide.dangerReason}
                    </span>
                  )}
                </>
              ) : (
                <span className="call-hint-text">
                  {oneClickDiscard
                    ? '패 위에 마우스를 올리면 대기패·유효패·위험도를 미리 볼 수 있고, 클릭하면 바로 버립니다.'
                    : '패를 클릭해 대기패·유효패를 확인한 뒤 한 번 더 클릭하거나 버튼을 눌러 버리세요.'}
                </span>
              )}
            </div>
          )}

          {/* My closed hand & melds */}
          <div className="my-hand-melds">
            <div className="hand-row" aria-label="내 손패">
              {displayHand.map((tileId, idx) => {
                const kind = tileIdToKind(tileId);
                const isDiscardable = obs.legalActions.some(
                  (a) => a.type === 'discard' && a.tileId === tileId && a.riichi === riichiMode
                );
                const isDrawn = obs.drawnTileId === tileId && idx === displayHand.length - 1;
                const guide = handGuidance?.discardGuides.get(tileId);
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
                    recommended={Boolean(beginnerGuide && guide?.isRecommended && isDiscardable)}
                    dangerLevel={beginnerGuide && guide ? guide.dangerLevel : 'neutral'}
                    showAssistLabel={tileAssistLabels}
                    onClick={() => handleTileClick(tileId)}
                    onHover={setHoveredKind}
                    onHoverTileId={setHoveredTileId}
                  />
                );
              })}
            </div>

            {obs.seats[0].melds.length > 0 && (
              <div className="melds-row" aria-label="내 부로">
                {obs.seats[0].melds.map((m, mIdx) => (
                  <MeldView
                    key={mIdx}
                    meld={m}
                    size="sm"
                    doraIndicators={obs.doraIndicators}
                    onHover={setHoveredKind}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Action bar */}
          <div className="action-bar" aria-label="가능한 행동">
            {!oneClickDiscard &&
              selectedTileId !== null &&
              obs.phaseType === 'discard' &&
              obs.turnSeat === 0 && (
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
                title="울지 않고 텐파이일 때 1,000점을 걸고 리치를 선언합니다."
              >
                {riichiMode ? '리치 취소' : '리치 선언'}
              </button>
            )}

            {callActions.length > 0 && (
              <div className="call-guide-list">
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
                  const guide = beginnerGuide ? analyzeCallActionGuidance(obs, act) : null;
                  const previewMeld = buildPreviewMeld(obs, act);
                  if (guide?.tone === 'caution' && cls === 'btn btn-primary') {
                    cls = 'btn btn-caution';
                  }
                  return (
                    <div key={`${act.type}-${idx}`} className="call-action-row">
                      {previewMeld ? (
                        <button
                          type="button"
                          className={`call-option-card ${guide?.tone === 'caution' ? 'caution' : ''}`}
                          onClick={() => dispatchHumanAction(act)}
                          aria-label={label}
                        >
                          <span>{label}</span>
                          <MeldView
                            meld={previewMeld}
                            size="xs"
                            doraIndicators={obs.doraIndicators}
                          />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className={cls}
                          onClick={() => dispatchHumanAction(act)}
                        >
                          {label}
                        </button>
                      )}
                      {guide && (guide.badge || guide.hint) && (
                        <span className="call-hint-text">
                          {guide.badge && (
                            <span
                              className={`badge ${
                                guide.tone === 'positive'
                                  ? 'badge-positive'
                                  : guide.tone === 'caution'
                                    ? 'badge-caution'
                                    : ''
                              }`}
                              style={{ marginRight: 6 }}
                            >
                              {guide.badge}
                            </span>
                          )}
                          {guide.hint}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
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
                          <td>{getCharacterMeta(charId).name}</td>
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

            {relayState && (
              <div style={{ margin: '12px 0' }}>
                <h3 style={{ marginBottom: 6 }}>
                  단체전 릴레이 현황 ({relayState.currentLegIndex + 1} /{' '}
                  {relayState.config.teams[0].roster.length}차전)
                </h3>
                <table className="score-table">
                  <thead>
                    <tr>
                      <th>팀</th>
                      <th>누적 점수</th>
                      <th>다음 출전</th>
                    </tr>
                  </thead>
                  <tbody>
                    {relayState.config.teams.map((t, idx) => (
                      <tr key={t.name}>
                        <td>{t.name}</td>
                        <td>{relayState.teamScores[idx]!.toLocaleString()}점</td>
                        <td>
                          {t.roster[relayState.currentLegIndex + 1]
                            ? getCharacterMeta(t.roster[relayState.currentLegIndex + 1]!).name
                            : '종료'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="action-bar">
              {relayState &&
                relayState.currentLegIndex + 1 < relayState.config.teams[0].roster.length && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      const nextRelay = advanceTeamRelayLeg(relayState);
                      setRelayState(nextRelay);
                      setMatchState(nextRelay.currentMatch);
                    }}
                  >
                    다음 선수 교대 ({relayState.currentLegIndex + 2}차전)
                  </button>
                )}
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
      {showRuleGuide && <RuleGuideModal onClose={() => setShowRuleGuide(false)} />}
    </div>
  );
}

export default App;
