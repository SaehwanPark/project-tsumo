# 오픈소스·무료 애셋 출처 및 라이선스

프로젝트: 쯔모는 아래의 공개 라이선스(CC0 1.0 퍼블릭 도메인) 애셋을 사용합니다.

## 마작패 벡터 그래픽 (`public/tiles/*.svg`)
- **출처:** [FluffyStuff/riichi-mahjong-tiles](https://github.com/FluffyStuff/riichi-mahjong-tiles)
- **라이선스:** [CC0 1.0 Universal (Public Domain)](https://creativecommons.org/publicdomain/zero/1.0/)
- **구성:** 만수·통수·삭수·자패·적도라·앞면·뒷면 총 39종 SVG

## 효과음 (`public/sounds/*.wav`)
- **출처:** [Kenney UI Audio](https://kenney.nl/assets/ui-audio) (via [Calinou/kenney-ui-audio](https://github.com/Calinou/kenney-ui-audio))
- **라이선스:** [CC0 1.0 Universal (Public Domain)](https://creativecommons.org/publicdomain/zero/1.0/)
- **구성:** 타패·배패·부로·리치·조작음 5종 WAV (브라우저 정책상 재생이 제한될 경우 Web Audio API 합성음으로 안전하게 대체)

## 화료 연출

- `public/voices/F2-*.wav`는 [Supertonic 2](https://huggingface.co/Supertone/supertonic-2) 기본 음색 F2로 직접 합성한 한국어 ‘론!’, ‘쯔모!’입니다. 앞뒤 무음과 음량을 조정한 24 kHz 모노 파일만 포함합니다. 실제 인물이나 성우의 녹음이 아닙니다.
- [모델 라이선스](https://huggingface.co/Supertone/supertonic-2/blob/main/LICENSE) 제6조와 부록 A에 따라 합성 음성임을 알리고 사칭 등 금지된 용도로 사용하지 않습니다. 위 CC0 목록에서 제외합니다.
- 패 착지와 화료 차임은 프로젝트에서 Web Audio로 직접 합성합니다. 외부 샘플을 사용하지 않습니다.
- 정산 읽기와 개별 설명은 같은 모델의 F3 음색으로 한국어 문장을 합성했습니다. `public/voices/narration.mp3`와 `explanations.mp3`의 각 구간은 `src/data/`의 같은 이름 JSON에 초 단위 시작점과 길이로 기록합니다. 위 합성 음성 사용 조건이 동일하게 적용됩니다.
