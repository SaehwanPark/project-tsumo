import type { CharacterId, MatchConfig, PlayerAction, PrngState, SeatIndex } from '../engine';

const VALID_CHARACTERS = new Set<CharacterId>(['none', 'collector', 'painter', 'twins', 'sentinel']);

export interface SavedMatchRecord {
  readonly config: MatchConfig;
  readonly actionLog: ReadonlyArray<{ readonly seat: SeatIndex; readonly action: PlayerAction }>;
  readonly cpuPrng: PrngState;
  readonly savedAt: string;
}

const ACTIVE_MATCH_KEY = 'project-tsumo:active-match:v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidSeatIndex(value: unknown): value is SeatIndex {
  return value === 0 || value === 1 || value === 2 || value === 3;
}

function parseSavedMatch(raw: unknown): SavedMatchRecord | null {
  if (!isRecord(raw)) return null;
  if (!isRecord(raw.config) || !Array.isArray(raw.actionLog) || !isRecord(raw.cpuPrng)) {
    return null;
  }
  const seed = raw.config.seed;
  const mode = raw.config.mode;
  if (typeof seed !== 'number' || (mode !== 'east' && mode !== 'hanchan')) {
    return null;
  }
  const abilityEnabled = raw.config.abilityEnabled === true;
  let characters: readonly [CharacterId, CharacterId, CharacterId, CharacterId] | undefined;
  if (Array.isArray(raw.config.characters) && raw.config.characters.length === 4) {
    const valid = raw.config.characters.every(
      (c): c is CharacterId => typeof c === 'string' && VALID_CHARACTERS.has(c as CharacterId)
    );
    if (valid) {
      characters = [
        raw.config.characters[0] as CharacterId,
        raw.config.characters[1] as CharacterId,
        raw.config.characters[2] as CharacterId,
        raw.config.characters[3] as CharacterId,
      ];
    }
  }
  const prngState = raw.cpuPrng.state;
  if (typeof prngState !== 'number') {
    return null;
  }
  const actionLog: Array<{ seat: SeatIndex; action: PlayerAction }> = [];
  for (const item of raw.actionLog) {
    if (!isRecord(item) || !isValidSeatIndex(item.seat) || !isRecord(item.action)) {
      return null;
    }
    if (typeof item.action.type !== 'string') return null;
    actionLog.push({
      seat: item.seat,
      action: item.action as unknown as PlayerAction,
    });
  }
  return {
    config: {
      seed,
      mode,
      abilityEnabled,
      ...(characters ? { characters } : {}),
    },
    actionLog,
    cpuPrng: { state: prngState },
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : '',
  };
}

export function saveActiveMatch(record: SavedMatchRecord): void {
  try {
    localStorage.setItem(ACTIVE_MATCH_KEY, JSON.stringify(record));
  } catch {
    // 저장 공간 부족 또는 비활성 환경에서는 조용히 무시
  }
}

export function loadActiveMatch(): SavedMatchRecord | null {
  try {
    const text = localStorage.getItem(ACTIVE_MATCH_KEY);
    if (!text) return null;
    const parsed: unknown = JSON.parse(text);
    return parseSavedMatch(parsed);
  } catch {
    return null;
  }
}

export function clearActiveMatch(): void {
  try {
    localStorage.removeItem(ACTIVE_MATCH_KEY);
  } catch {
    // 무시
  }
}
