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


profiles = json.loads(Path('src/data/win-styles.json').read_text())
for voice in sorted({profile['voice'] for profile in profiles.values()}):
  for method, text in [('ron', '론!'), ('tsumo', '쯔모!')]:
    encode(f'{voice}-{method}', clip(text, voice, True), '.wav')
guide = dict(re.findall(r"  (\w+): '([^']+)'", Path('src/win/guide.ts').read_text()))
if len(guide) != 45:
  raise ValueError('역과 보너스 설명 목록을 확인하세요.')
pack('explanations', guide)
