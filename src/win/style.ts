import styles from '../data/win-styles.json';
import type { HandScoreResult } from '../engine';
import type { Pattern } from './reveal';

export const voices = {
  F1: '차분함', F2: '활발함', F3: '부드러움', F4: '씩씩함', F5: '또렷함',
  M1: '경쾌함', M2: '묵직함', M3: '담담함',
};
export type Voice = keyof typeof voices;
interface Style {
  readonly voice: Voice;
  readonly preferred?: Pattern;
}
const standard: Style = { voice: 'F2' };

function isVoice(value: unknown): value is Voice {
  return typeof value === 'string' && Object.hasOwn(voices, value);
}

function parseStyle(value: unknown): Style {
  if (!value || typeof value !== 'object' || !('voice' in value) || !('preferred' in value)) return standard;
  const { voice, preferred } = value;
  if (!isVoice(voice) || (preferred !== 'sweep' && preferred !== 'together' && preferred !== 'outward')) return standard;
  return { voice, preferred };
}

const profiles = new Map(Object.entries(styles).map(([id, value]) => [id, parseStyle(value)]));

export function winStyle(characterId: string) {
  return profiles.get(characterId) ?? standard;
}

export function winGrade(score: HandScoreResult) {
  if (score.basePoints >= 8000) return 'yakuman';
  if (score.basePoints >= 6000) return 'sanbaiman';
  if (score.basePoints >= 4000) return 'baiman';
  if (score.basePoints >= 3000) return 'haneman';
  if (score.basePoints >= 2000) return 'mangan';
  return 'regular';
}
