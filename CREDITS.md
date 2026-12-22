# 오픈소스·무료 애셋 출처 및 라이선스

마작패와 기존 조작음은 CC0 애셋입니다. 화료 연출에 사용하는 합성 음성의 출처와 조건은 아래에 별도로 적습니다.

## 마작패 벡터 그래픽 (`public/tiles/*.svg`)
- **출처:** [FluffyStuff/riichi-mahjong-tiles](https://github.com/FluffyStuff/riichi-mahjong-tiles)
- **라이선스:** [CC0 1.0 Universal (Public Domain)](https://creativecommons.org/publicdomain/zero/1.0/)
- **구성:** 만수·통수·삭수·자패·적도라·앞면·뒷면 총 39종 SVG

## 효과음 (`public/sounds/*.wav`)
- **출처:** [Kenney UI Audio](https://kenney.nl/assets/ui-audio) (via [Calinou/kenney-ui-audio](https://github.com/Calinou/kenney-ui-audio))
- **라이선스:** [CC0 1.0 Universal (Public Domain)](https://creativecommons.org/publicdomain/zero/1.0/)
- **구성:** 타패·배패·부로·리치·조작음 5종 WAV (브라우저 정책상 재생이 제한될 경우 Web Audio API 합성음으로 안전하게 대체)

## 화료 연출

- `public/voices/*.wav`는 [Supertonic 2](https://huggingface.co/Supertone/supertonic-2) 공용 음색 F1~F5와 M1~M3으로 직접 합성한 한국어 ‘론!’, ‘쯔모!’입니다. 앞뒤 무음과 음량을 조정한 24 kHz 모노 파일만 포함합니다. 실제 인물이나 성우의 녹음이 아닙니다.
- [모델 라이선스](https://huggingface.co/Supertone/supertonic-2/blob/main/LICENSE) 제6조와 부록 A에 따라 합성 음성임을 알리고 사칭 등 금지된 용도로 사용하지 않습니다. 위 CC0 목록에서 제외합니다.
- 패 착지와 화료 차임은 프로젝트에서 Web Audio로 직접 합성합니다. 외부 샘플을 사용하지 않습니다.
- 정산 안내(`public/voices/narration.mp3`)와 개별 역·보너스 해설(`public/voices/explanations.mp3`)은 [Qwen3-TTS CustomVoice](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice)의 기본 한국어 음색 Sohee로 합성했습니다. [MLX 8비트 모델](https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-8bit/tree/41d3337e8b7f2843a75841595fc14e4b9a7a4b96)은 Apache-2.0으로 배포됩니다. 게임은 미리 합성한 음원만 재생합니다.

### 음성 파일을 다시 만들 때

저장소의 파일을 그대로 사용하면 별도 설치가 필요 없습니다. 음성을 새로 합성할 때는 FFmpeg와 용도별 Python 3.11 가상 환경을 준비하고 저장소 루트에서 실행합니다.

- 론·쯔모 선언은 `supertonic==1.3.1`, `numpy`, `soundfile`을 설치하고 `python scripts/generate-voices.py`를 실행합니다. 중간 WAV는 `_workspace/supertonic-2/`에 남깁니다.
- 정산 안내와 개별 해설은 Apple Silicon에서 `mlx-audio==0.6.12`, `mlx==0.33.0`, `transformers==5.27.1`, `numpy==2.4.6`, `soundfile==0.14.0`을 설치하고 `python scripts/generate-narration.py`를 실행합니다. 지정된 모델을 내려받거나 `TSUMO_TTS_MODEL`의 로컬 경로를 사용합니다. 개별 해설 문구는 [정산 설명](src/win/guide.ts)에서 가져옵니다. 중간 WAV는 `_workspace/narration/`에 남깁니다.
- [정산 제작 목록](scripts/narration-takes.json)의 값은 합성 문구, 난수 시드, 두 번째 낱말부터 강조를 바꾸는 원본 시각(10ms 단위)입니다. 새 문구는 발음을 직접 듣고 경계를 정합니다. 등급 앞에서 마침표로 쉰 부분은 이어 읽기에도 씁니다. 억양과 잘린 음절이 없는지 확인한 뒤 음원과 재생 목록을 함께 반영합니다.
- `src/data/explanations.json`과 `src/data/narration.json`에는 재생 시작점, 길이, 구절 안에서 강조가 바뀌는 상대 시각을 초 단위로 적습니다. 정산 구절 끝의 쉼표는 이어 읽기, 느낌표는 끝맺음입니다.
- 총 판수 음성(`1판`~`20판`)은 Apple Silicon에서 `scripts/narration-takes.json`에 한자어 수사 문구(`"1판!": ["일 판!", 시드]`, `"5판, 만관!": ["오 판. 만관!", 시드, 경계]`, `"6판, 하네만!": ["육 판. 하네만!", ...]`, `"13판, 헤아림 역만!": ["십삼 판. 헤아림 역만!", ...]`)를 추가하고 직접 발음·경계를 확인한 뒤 재생성하면 됩니다. 음원이 추가되기 전에는 한국어 브라우저 음성으로 보조 재생하며, 추가 후에는 코드 변경 없이 녹음 음원을 우선 사용합니다.
