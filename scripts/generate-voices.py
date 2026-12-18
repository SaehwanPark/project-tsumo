"""저장소 루트에서 실행하는 선택형 음성 제작 도구. 설치 방법과 사용 조건은 CREDITS.md 참고."""
import hashlib
import json
from pathlib import Path
import re
import subprocess

import numpy as np
import soundfile as sf
from supertonic import TTS

cache = Path('_workspace/supertonic-2')
cache.mkdir(parents=True, exist_ok=True)
voices = Path('public/voices')
voices.mkdir(parents=True, exist_ok=True)
tts = TTS(model='supertonic-2', intra_op_num_threads=4)
rate = tts.sample_rate


def number(n):
  if n == 0:
    return '영'
  if n >= 10000:
    return (number(n // 10000) if n >= 20000 else '') + '만' + (number(n % 10000) if n % 10000 else '')
  result = ''
  for i, unit in enumerate(['', '십', '백', '천']):
    digit = n // 10**i % 10
    if digit:
      word = '' if digit == 1 and unit else '영일이삼사오육칠팔구'[digit]
      result = word + unit + result
  return result


def clip(text, voice='F3', call=False):
  key = f'{voice}/{call}/{text}'
  path = cache / (hashlib.sha256(key.encode()).hexdigest() + '.wav')
  if not path.exists():
    np.random.seed(47 if call else 31)
    style = tts.get_voice_style(voice_name=voice)
    wav, _ = tts.synthesize(text, style, total_steps=16 if call else 10, lang='ko', speed=1 if call else 1.14)
    wav = wav.flatten() / np.max(np.abs(wav))
    active = np.where(np.abs(wav) > (0.019 if call else 0.012))[0]
    lead, tail = (1650, 2250) if call else (2250, 3450)
    wav = wav[max(0, active.min() - lead):active.max() + tail]
    wav[:600] *= np.linspace(0, 1, 600)
    wav[-1850:] *= np.linspace(1, 0, 1850)
    sf.write(path, wav * (0.88 if call else 0.9), rate)
  return sf.read(path)[0]


def encode(name, samples, suffix):
  source = cache / (name + '.wav')
  sf.write(source, samples, rate)
  args = ['-b:a', '56k'] if suffix == '.mp3' else []
  subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', source, '-ar', '24000', *args, voices / (name + suffix)], check=True)


def pack(name, words):
  # 한 파일 안에서 각 구간의 시작 시각과 길이를 초로 기록한다.
  index = []
  chunks = []
  pos = 0
  silence = np.zeros(rate // 10)
  for key, text in words.items():
    samples = clip(text)
    bounds = [round(pos / rate, 4), round(len(samples) / rate, 4)]
    index.append(f'  {json.dumps(key, ensure_ascii=False)}: {bounds}')
    chunks.extend([samples, silence])
    pos += len(samples) + len(silence)
  encode(name, np.concatenate(chunks), '.mp3')
  Path(f'src/data/{name}.json').write_text('{\n' + ',\n'.join(index) + '\n}\n')


def narration():
  source = Path('src/engine/yaku.ts').read_text()
  words = {name: name + '.' for name in re.findall("name: '([^']+)'", source)}
  for label, kinds in [('역패', '백발중'), ('장풍', '동남서북'), ('자풍', '동남서북')]:
    for kind in kinds:
      words[f'{label}({kind})'] = f'{label}, {kind}.'
  for seat in ['나', '하가', '대면', '상가']:
    for method in ['론', '쯔모']:
      words[f'{seat} {method}'] = f'{seat}, {method}.'
  for label in ['도라', '적도라', '우라도라', '만관', '하네만', '배만', '삼배만', '역만', '헤아림 역만',
                '론 금액', '친', '자 한 명당', '세 명이 각각', '책임지불', '본장', '공탁', '지급 조정', '최종 증감', '플러스', '마이너스']:
    words[label] = label + '.'
  for i, word in enumerate(['한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟'], 1):
    words[f'{i}배 역만'] = word + ' 배 역만.'
  for i in range(1, 71):
    words[f'{i}판'] = number(i) + ' 판.'
  for i in [25, *range(20, 181, 10)]:
    words[f'{i}부'] = number(i) + ' 부.'
  for i in range(0, 10000, 100):
    words[f'{i}점'] = number(i) + ' 점.'
  for i in range(10000, 310000, 10000):
    words[str(i)] = number(i) + '.'
    words[f'{i}점'] = number(i) + ' 점.'
  # 짧은 고유명사의 중간 음절이 생략되지 않도록 억양을 바꾼다.
  words['대면 론'] = '대면, 론!'
  words['치또이츠'] = '치또이츠!'
  return words


profiles = json.loads(Path('src/data/win-styles.json').read_text())
for voice in sorted({profile['voice'] for profile in profiles.values()}):
  for method, text in [('ron', '론!'), ('tsumo', '쯔모!')]:
    encode(f'{voice}-{method}', clip(text, voice, True), '.wav')
pack('narration', narration())
guide = dict(re.findall(r"  (\w+): '([^']+)'", Path('src/win/guide.ts').read_text()))
if len(guide) != 45:
  raise ValueError('역과 보너스 설명 목록을 확인하세요.')
pack('explanations', guide)
