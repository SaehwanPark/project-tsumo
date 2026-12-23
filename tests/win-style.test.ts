import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { listPlayableCharacters, observeMatch, replayMatch } from '../src/engine';
import profiles from '../src/data/win-styles.json';
import { choosePattern, revealTiming } from '../src/win/reveal';
import { voices, winGrade, winStyle } from '../src/win/style';
import { winScene } from './win-scene';

describe('화료 연출 전용 데이터', () => {
  it('현재 플레이 가능 캐릭터 전원이 유효한 음색과 패턴을 사용하며 일반전과 누락에는 기본값을 쓴다', () => {
    const roster = listPlayableCharacters().map(c => c.id);
    expect(roster.length).toBeGreaterThanOrEqual(48);
    expect(Object.keys(profiles).sort()).toEqual(roster.sort());
    for (const id of roster) {
      const style = winStyle(id);
      expect(style.preferred).toBeDefined();
      expect(voices[style.voice]).toBeTruthy();
      const patterns = Array.from({ length: 100 }, (_, i) => choosePattern((i + 0.5) / 100, style.preferred));
      expect(new Set(patterns).size).toBe(3);
      expect(patterns.filter(p => p === style.preferred)).toHaveLength(60);
    }
    expect(winStyle('none')).toEqual({ voice: 'F2' });
    expect(winStyle('unknown')).toEqual(winStyle('none'));
  });

  it('공용 음색 8종에 론·쯔모 파일이 있고 재생 시간 안에 끝난다', () => {
    for (const style of Object.values(profiles)) {
      expect(voices[style.voice as keyof typeof voices]).toBeTruthy();
    }
    for (const voice of Object.keys(voices)) {
      for (const method of ['ron', 'tsumo']) {
        const wave = readFileSync(`public/voices/${voice}-${method}.wav`);
        expect(wave.toString('ascii', 0, 4)).toBe('RIFF');
        const seconds = wave.readUInt32LE(wave.indexOf('data') + 4) / wave.readUInt32LE(28);
        expect(seconds).toBeGreaterThan(0.3);
        expect(seconds).toBeLessThan(0.79);
      }
    }
  });

  it('한 더블론 안에서도 만관과 일반 화료를 구분하고 패보는 그대로 재현된다', () => {
    const { after } = winScene(160, 2);
    const hands = observeMatch(after, 0).winningHands;
    expect(hands.map(hand => winGrade(hand.score))).toEqual(['mangan', 'regular']);
    for (const speed of [0, 0.65, 1, 1.6]) {
      for (const hand of hands) revealTiming(hand.concealed.length + 1, choosePattern(.7), speed);
    }
    const replay = replayMatch(after.config, after.actionLog);
    expect(replay.ok && replay.state).toEqual(after);
  });
});
