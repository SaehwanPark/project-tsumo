"""선택한 한국어 정산 구절과 화면 강조 시각을 함께 만든다. 제작 환경은 CREDITS.md 참고."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess

import mlx.core as mx
import numpy as np
import soundfile as sf
from huggingface_hub import snapshot_download
from mlx_audio.tts.utils import load_model

revision = '41d3337e8b7f2843a75841595fc14e4b9a7a4b96'
announcement = ('Announce a mahjong victory in crisp, native Korean, like a cheerful, energetic game announcer. '
               'Read quickly and rhythmically. A slight lift in pitch on each name, with a bright, decisive finish!')
explanation = ('Explain how this mahjong hand won to a friend playing for the first time. '
               'Use natural, modern Seoul Korean, like a friendly and cheerful Korean game guide. '
               'Keep it conversational, clear, and brisk. Read exactly as written.')
rate = 24000
frame = rate // 100  # 원본의 강조 시각과 무음 편집 단위는 10ms
cache = Path('_workspace/narration')
cache.mkdir(parents=True, exist_ok=True)


def explanation_takes():
  guide = dict(re.findall(r"  (\w+): '([^']+)'", Path('src/win/guide.ts').read_text()))
  if len(guide) != 45:
    raise ValueError('역과 보너스 설명 목록을 확인하세요.')
  # 문장마다 수사와 역 이름의 발음, 들숨 위치를 비교해 고른 시드.
  alternate = {
    'riichi', 'pinfu', 'houtei', 'iipeikou', 'ryanpeikou', 'yakuhai_seat', 'yakuhai_round',
    'ittsu', 'sanankou', 'sankantsu', 'shousangen', 'junchan', 'honitsu', 'suuankou', 'daisangen',
    'ryuuiisou', 'chinroutou', 'chuuren', 'redDora', 'uraDora',
  }
  return {key: (text, 63 if key in alternate else 48) for key, text in guide.items()}


def synthesize(model, text, seed, guide):
  settings = dict(text=text, speaker='Sohee', language='Korean', temperature=0.68,
                  max_tokens=250 if guide else 150, instruct=explanation if guide else announcement)
  key = json.dumps([revision, settings, seed])
  path = cache / (hashlib.sha256(key.encode()).hexdigest() + '.wav')
  if not path.exists():
    mx.random.seed(seed)
    chunks = model.generate_custom_voice(**settings)
    audio = np.concatenate([np.array(chunk.audio).reshape(-1) for chunk in chunks])
    sf.write(path, audio / max(0.001, np.max(np.abs(audio))) * 0.9, rate, subtype='PCM_16')
  return sf.read(path)[0]


def edit(audio, marks, guide):
  rms = np.sqrt(np.mean(audio.reshape(-1, frame) ** 2, axis=1))
  active = np.flatnonzero(rms >= 0.008)
  if not len(active) or any(mark <= active[0] or mark >= active[-1] for mark in marks):
    raise ValueError('원본 음성과 강조 시각이 맞지 않습니다.')
  keep = np.zeros(len(rms), dtype=bool)
  keep[max(0, active[0] - 4):] = True
  # 발화 속도와 높이는 유지하고 긴 쉼만 줄인다. 말이 붙어 있는 곳은 자르지 않는다.
  if guide:
    for i in np.flatnonzero(np.diff(active) > 34):
      keep[active[i] + 17:active[i + 1] - 17] = False
  for mark in marks:
    left = active[active < mark][-1] + 1
    right = active[active >= mark][0]
    half = 10 if mark == marks[-1] else 7
    if right - left > 2 * half:
      keep[left + half:right - half] = False
  times = [int(keep[:mark].sum()) for mark in marks]
  samples = audio.reshape(-1, frame)[keep].flatten()
  samples *= min(0.95 / np.max(np.abs(samples)), 0.14 / np.sqrt(np.mean(rms[active] ** 2)))
  samples[:frame] *= np.linspace(0, 1, frame)
  samples[-frame:] *= np.linspace(1, 0, frame)
  return np.pad(samples, (0, 3 * frame)), times


def pack(model, name, takes):
  guide = name == 'explanations'
  index = {}
  chunks = []
  position = 0
  for key, (text, seed, *marks) in takes.items():
    if not guide and (not key.endswith('!') or len(marks) != key.count(', ') or marks != sorted(set(marks))):
      raise ValueError(f'강조할 낱말과 시각을 확인하세요. {key}')
    samples, times = edit(synthesize(model, text, seed, guide), marks, guide)
    start = position / 100
    seconds = [time / 100 for time in times]
    index[key] = [start, len(samples) / rate, *seconds]
    # 등급 직전의 쉼까지 잘라 다른 조합의 이어 읽기에 쓴다. 같은 음원을 중복 저장하지 않는다.
    if marks and '. ' in text:
      prefix = key.rsplit(', ', 1)[0] + ','
      cut = times[-1] * frame
      if np.max(np.abs(samples[cut - frame:cut + frame])) < 0.04:
        index.setdefault(prefix, [start, seconds[-1], *seconds[:-1]])
      elif len(marks) == 1 and prefix not in index:
        raise ValueError(f'이어 읽기가 발화 도중 잘립니다. {prefix}')
    chunks.extend([samples, np.zeros(10 * frame)])
    position += len(samples) // frame + 10
  source = cache / f'{name}.wav'
  sf.write(source, np.concatenate(chunks), rate)
  bitrate = '64k' if guide else '80k'
  subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', source, '-b:a', bitrate, f'public/voices/{name}.mp3'], check=True)
  lines = [f'  {json.dumps(key, ensure_ascii=False)}: {bounds}' for key, bounds in index.items()]
  Path(f'src/data/{name}.json').write_text('{\n' + ',\n'.join(lines) + '\n}\n')


if __name__ == '__main__':
  location = os.getenv('TSUMO_TTS_MODEL') or snapshot_download(
    'mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-8bit', revision=revision)
  model = load_model(location)
  if model.sample_rate != rate:
    raise ValueError('24 kHz 모델이 필요합니다.')
  pack(model, 'narration', json.loads(Path('scripts/narration-takes.json').read_text()))
  pack(model, 'explanations', explanation_takes())
