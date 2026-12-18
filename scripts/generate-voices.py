"""저장소 루트에서 실행하는 선택형 음성 제작 도구. 설치 방법과 사용 조건은 CREDITS.md 참고."""
import hashlib
import json
from pathlib import Path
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


def declaration(text, voice):
  key = f'{voice}/{text}'
  path = cache / (hashlib.sha256(key.encode()).hexdigest() + '.wav')
  if not path.exists():
    np.random.seed(47)
    style = tts.get_voice_style(voice_name=voice)
    wav, _ = tts.synthesize(text, style, total_steps=16, lang='ko', speed=1)
    wav = wav.flatten() / np.max(np.abs(wav))
    active = np.where(np.abs(wav) > 0.019)[0]
    lead, tail = 1650, 2250
    wav = wav[max(0, active.min() - lead):active.max() + tail]
    wav[:600] *= np.linspace(0, 1, 600)
    wav[-1850:] *= np.linspace(1, 0, 1850)
    sf.write(path, wav * 0.88, rate)
  return path


profiles = json.loads(Path('src/data/win-styles.json').read_text())
for voice in sorted({profile['voice'] for profile in profiles.values()}):
  for method, text in [('ron', '론!'), ('tsumo', '쯔모!')]:
    source = declaration(text, voice)
    target = voices / f'{voice}-{method}.wav'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', source, '-ar', '24000', target], check=True)
