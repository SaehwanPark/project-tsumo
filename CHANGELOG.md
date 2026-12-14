# 변경 이력

[버전 기준](AGENTS.md)에 따라 코드나 런타임 동작이 바뀐 버전만 최신순으로 기록합니다. 각 항목에 `a.b.c (YYYY-MM-DD)`, 변경 내용과 관련 PR을 적습니다.

## 0.6.0 (2026-12-13)
- P6 밸런스 비교 실험 및 문서 동기화 (`scripts/run-balance.ts`, `docs/balance-report.md`, 캐릭터 수치 조정, 능력전 Playwright 검증 확장 및 `README.md` 최신화) (#9)

## 0.5.0 (2026-12-13)
- P5 능력전 첫 플레이: 첫 네 캐릭터(수집가·염색가·쌍둥이·파수꾼) 능력 엔진(`src/engine/abilities.ts`), 일반 쯔모 패산 교환·비공개 관찰 보장, 능력전 UI·복기 통계 및 일반전 동일성 검증(#8)

## 0.4.0 (2026-12-13)
- P4 일반전 완성: 수비·점수 상황 인식 CPU(`src/cpu/cpu.ts`), 중단·재개 저장소(`src/storage/match-storage.ts`), 패보 복기(`src/components/ReplayModal.tsx`), 선택형 샨텐 도움말, 반장전 및 Playwright 실화면 검증(#7)

## 0.3.0 (2026-12-13)
- P3 일반전 첫 플레이 구현 (`src/cpu/cpu.ts` 기본·표준 CPU, `src/App.tsx`·`src/components/TileView.tsx` 한국어 브라우저 마작 UI, 키보드·마우스 조작, 리치·부로·정산 화면) (#6)

## 0.2.0 (2026-12-13)
- P2 대국 진행 엔진 구현 (`src/engine/match-engine.ts`: 배패·타패·부로·리치·론·쯔모·유국·연장전·정산, 좌석별 관찰 계약, 결정론적 재현 및 fast-check 불변식 검증) (#5)

## 0.1.0 (2026-12-13)
- P1 손패 분석과 점수 계산 엔진 구현 (`src/engine/`: 패 식별·표기, 샨텐·대기 분석, 면자 분해, 역·부·판·지급액 계산 및 Vitest 검증) (#4)
