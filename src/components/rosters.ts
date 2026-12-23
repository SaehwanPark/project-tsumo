import type { CharacterId } from '../engine';

export const schools = [
  { name: '키요스미 고교', ids: ['c01_saki', 'c02_nodoka', 'c03_yuki', 'c04_hisa', 'c05_mako'] },
  { name: '류몬부치 고교', ids: ['c06_touka', 'c07_koromo', 'c08_hajime', 'c09_jun', 'c38_tomoki'] },
  { name: '카제코시 여고', ids: ['c10_mihoko', 'c11_kana', 'c12_miharu'] },
  { name: '츠루가 학원', ids: ['c13_yumi', 'c14_momoko', 'c15_kaori', 'c39_satomi'] },
  { name: '아치가 여학원', ids: ['c18_shizuno', 'c19_yuu', 'c20_kuro', 'c21_arata', 'c22_ako'] },
  { name: '센리야마 여고', ids: ['c23_ryuka', 'c24_toki', 'c25_sera', 'c26_izumi', 'c27_hiroko'] },
  { name: '신도지 여고', ids: ['c28_kirame', 'c29_yoshiko', 'c30_hitomi', 'c31_mairu', 'c32_himeko'] },
  { name: '시라이토다이 고교', ids: ['c33_teru', 'c34_sumire', 'c35_takami', 'c36_seiko', 'c37_awai'] },
  { name: '에이스이 여고', ids: ['c44_komaki', 'c45_tomoe', 'c46_haru', 'c47_hatsumi', 'c48_kasumi'] },
  { name: '미야모리 여고', ids: ['c49_shiromi', 'c50_aislinn', 'c51_kurumi', 'c52_sae', 'c53_toyone'] },
  { name: '린카이 여고', ids: ['c54_satoha', 'c55_huiyu', 'c56_myeonghwa', 'c57_megan', 'c58_nelly'] },
  { name: '기타 소속', ids: ['c16_yasuko', 'c17_maho', 'c40_yae', 'c41_harue', 'c42_kyotaro', 'c43_kei'] },
];

export type Lineup = readonly [CharacterId, CharacterId, CharacterId, CharacterId];
export const modes = { normal: '일반전', saki: '능력전 (사키)' };
export type GameMode = keyof typeof modes;

export function gameMode(enabled: boolean): GameMode {
  return enabled ? 'saki' : 'normal';
}

export function selectCharacter(lineup: Lineup, seat: 0 | 1 | 2 | 3, id: CharacterId): Lineup {
  const next: [string, string, string, string] = [...lineup];
  const previous = lineup.indexOf(id);
  if (previous >= 0) next[previous] = lineup[seat];
  next[seat] = id;
  return next;
}
