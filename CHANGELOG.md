# 변경 이력

[버전 기준](AGENTS.md)에 따라 코드나 런타임 동작이 바뀐 버전만 최신순으로 기록합니다. 각 항목에 `a.b.c (YYYY-MM-DD)`, 변경 내용과 관련 PR을 적습니다.

## 0.28.0 (2026-12-23)
- [전국편 확장 4/4: 린카이 여고 5명 도입 및 58명 밸런스·실화면·문서 마감 #59](https://github.com/SaehwanPark/project-tsumo/pull/59) — **린카이 여고 5명**(`c54_satoha`~`c58_nelly`) 도입으로 **12개 그룹 58명** 명단 완성(`catalogVersion: "0.20.0"`), 듀얼 대상·파도 상태 배지, 최명화 자풍/장풍 유지 CPU 정책, 장기 랭크 58명(CPU 전용 13탁, 휴식 2명), 밸런스 조정(에이슬린·시로미)·리포트·실화면 검증·저장소 문서 동기화 (`Refs #51`, `Refs #55`).

## 0.27.3 (2026-12-23)
- [전국편 확장 3/4: 미야모리 여고 5명 도입 및 표적 봉인 UI·추격 리치 구현 #58](https://github.com/SaehwanPark/project-tsumo/pull/58) — **미야모리 여고 5명**(`c49_shiromi`~`c53_toyone`) 도입(총 53명), 우스자와 사에 표적 봉인 선택 UI·배지(잔여 횟수·표적·발동 시도 감지) 및 CPU 위협 대상 우선 봉인 정책, 시로미 화료 반동·에이슬린 멘젠/타패 경계·토요네 4부로 나체단기/추격 리치 선부 적용 (`Refs #51`, `Refs #52`).

## 0.27.2 (2026-12-23)
- [전국편 확장 2/4: 에이스이 여고 5명 도입·능력전 통합·비파괴 장기 랭크 마이그레이션 #57](https://github.com/SaehwanPark/project-tsumo/pull/57) — 기존 4인(`collector`·`painter`·`twins`·`sentinel`) 제거 및 `능력전 (기타)` 모드를 `능력전 (사키)`로 통합, **에이스이 여고 5명**(`c44_komaki`~`c48_kasumi`) 도입(총 48명). 장기 랭크전을 리셋하지 않고 기존 전적·MMR·LP를 보존하며 신규 추가 캐릭터를 기본 티어(1500 MMR / 1000 LP, 실버 II 0 LP)로 편입하는 에포크 기반 마이그레이션 추가 (`Refs #51`, `Refs #54`).

## 0.27.1 (2026-12-23)
- [전국편 확장 1/4: 신규 3개 학교용 공통 도메인 연산·스키마·계약 테스트 #56](https://github.com/SaehwanPark/project-tsumo/pull/56) — `windTiles`, `declaredSuit.includeHonors`, `avoidDeclaredSuit`, `firstRiichi`/`duelTarget` 대상, `ownerChasingRiichi`·`seatWindIs`·`hasMeldOfKinds`·타패 수/타가 텐파이 조건, `rollRoundTier`·`rollRoundWave`·화료 반동 플래그, `seal_target` 표적 봉인(면역·시즈노 충돌 우선순위 포함), 추격 리치 듀얼 상태와 JSON Schema 동기화. 기존 43명·일반전 RNG 및 동작 유지 (`Refs #51`, `Refs #53`).

## 0.27.0 (2026-12-22)
- [정산 판수와 등급을 Sohee 음성으로 이어 읽기 #50](https://github.com/SaehwanPark/project-tsumo/pull/50) — 1~20판을 역과 같은 음색으로 읽습니다. 만관 이상은 “오 판, 만관!”처럼 판수와 등급을 한 호흡으로 읽습니다.

## 0.26.0 (2026-12-22)
- [캐릭터 모드 좌석명 통일 및 정산 판수 낭독 #49](https://github.com/SaehwanPark/project-tsumo/pull/49) — 능력전·장기 랭크의 국 정산·화료자 정산·최종 순위표에서 `CPU 1~3` 대신 `캐릭터 이름 (위치)`(내 좌석은 `캐릭터 이름 (나)`) 형식으로 표시합니다. 일반전과 무능력(`none`) 좌석은 기존 좌석명을 유지합니다. 역만 이외의 화료 정산 읽기에서 총 판수를 한자어 수사(`일 판`, `이 판`, `오 판` 등)로 추가하고 만관 이상이면 등급과 함께 읽습니다. 사전 녹음 파일에 없는 판수는 한국어 브라우저 음성으로 보조 재생하며, 음원 재생성 시 별도 코드 변경 없이 녹음 음원을 우선 사용합니다.

## 0.25.0 (2026-12-18)
- [짧은 한국어 정산 음성 #48](https://github.com/SaehwanPark/project-tsumo/pull/48) — 화료한 역 이름을 이어 읽고 만관 이상이면 등급으로 마칩니다. 자주 나오는 조합을 한 문장으로 합성하고 음성에 맞춰 역을 강조합니다. 개별 설명 45개도 같은 한국어 음색으로 들을 수 있습니다. 도라와 판·부, 지급액은 정산창에서 확인할 수 있습니다.

## 0.24.0 (2026-12-18)
- [화료자별 선언과 유국 손패 공개 #47](https://github.com/SaehwanPark/project-tsumo/pull/47) — 플레이어도 론·쯔모를 음성으로 선언합니다. 모든 역과 점수를 기본으로 읽고, 더블론은 한 사람씩 정산합니다. 유국에서는 CPU가 돌아가며 각자 손패 전체를 펼칩니다. 공개한 패는 다음 국까지 유지하며 정산창의 **탁 보기**와 복기에서 확인할 수 있습니다.

## 0.23.0 (2026-12-18)
- [정산 해설과 캐릭터별 화료 연출 #46](https://github.com/SaehwanPark/project-tsumo/pull/46) — 역을 선택해 실제 패 묶음과 조건을 확인하고 한국어로 정산과 설명을 들을 수 있습니다. 47명의 선언 음색과 공개 리듬을 달리하고 만관 이상은 화료자별로 강조합니다.

## 0.22.0 (2026-12-18)
- [화료 선언과 손패 공개 #45](https://github.com/SaehwanPark/project-tsumo/pull/45) — CPU가 론·쯔모를 선언하고 손패를 펼칩니다. 정산에서 화료자별 완성패와 화료패를 확인하고, 대국 설정에서 음성·효과음과 동작 속도를 조절할 수 있습니다.

## 0.21.0 (2026-12-16)
- [장기 랭크 종료와 새 리그 시작 #37](https://github.com/SaehwanPark/project-tsumo/pull/37) — 로비와 최종 순위에서 랭크 종료를 확인하면 현재 랭크 대국과 전적을 지우고 캐릭터와 대국 길이를 다시 고를 수 있습니다. 일반 대국 저장은 유지됩니다.

## 0.20.0 (2026-12-15)
- [능력전 중복 출전 방지와 장기 랭크 #36](https://github.com/SaehwanPark/project-tsumo/pull/36) — 같은 캐릭터를 고르면 자리를 교환합니다. 47명이 참여하는 장기 랭크에서 매 회차 무작위로 편성한 11탁의 결과와 MMR·티어를 기록합니다. CPU 전용 10탁은 화면 없이 진행하며, 일반 대국과 별도로 저장하고 이어할 수 있습니다.

## 0.19.0 (2026-12-15)
- [능력전 분리와 사키 능력 조정 #35](https://github.com/SaehwanPark/project-tsumo/pull/35) — 능력전 (기타) 4명과 능력전 (사키) 43명으로 나누고 학교별 선택과 CPU 편성을 추가했습니다. 사키 모드에서 마호는 같은 명단의 능력만 복사합니다. 쿠로의 도라 수집과 사키·히사·토오카·아라타·스미레의 패 보정을 강화했습니다.

## 0.18.0 (2026-12-14)
- [대국·복기 화면 개편 #34](https://github.com/SaehwanPark/project-tsumo/pull/34) — 입체 탁과 평면 탁을 전환하고 중앙 점수판 주변에서 네 방향의 버림패와 남은 패산을 확인할 수 있습니다. 도라와 설정을 모서리로 옮기고 모바일에서도 손패를 한 줄에 표시합니다. 방향키는 버릴 수 있는 패만 선택합니다.

## 0.17.0 (2026-12-14)
- 능력 확장 E8: C17 유메노 마호 능력 복사 도입, `copyPoolPolicy`(자기·순환·무능력·개인전 팀전용 제외)·`getEffectiveSeatPlan`(소유자 마호 유지 및 상태 독립 귀속)·새 국 전이 시 복사 상태 초기화·복사 대상 UI/CPU 연동 및 E8 계약 검증(`tests/ability-e8.test.ts`) 완료

## 0.16.0 (2026-12-14)
- 능력 확장 E7: 팀 릴레이와 마이루·히메코 연계(C31 시로우즈 마이루·C32 츠루타 히메코) 도입, 4팀 선수 교대·누적 점수 계승 엔진(`src/engine/team-relay.ts`)·장풍/국/본장 예약 연결·예약 배패 시 아와이 방해 면역(`grantsOpeningDisruptImmunity`)·UI 단체전 릴레이 모드 및 E7 계약 검증(`tests/ability-e7.test.ts`) 추가

## 0.15.0 (2026-12-14)
- 능력 확장 E6: 장 지배·배패 충돌·생존 캐릭터 3명(C18 시즈노·C28 키라메·C37 아와이) 도입, `suppressDrawEffect`(시즈노 후반 능력 억제)·`beforeDiscardLegal`(키라메 안전패 존재 시 위험패 제한)·`beforeSettlement`(론 지급 바닥 보호 및 복수 론 수령액 비례 조정)·`disruptOpponentOpeningHands`(아와이 순위 조건 및 복수 배패 제약 동시 해결, `immuneToOpeningDisrupt` 수용) 추가 및 E6 계약 검증(`tests/ability-e6.test.ts`) 완료

## 0.14.0 (2026-12-14)
- 능력 확장 E5: 영상패·해저·예지 캐릭터 3명(C01 사키·C07 코로모·C24 토키) 도입, 타가 깡 봉인(`sealThisRound`), 코로모 해저 실물 패 보존(`haiteiReservedTileId`·`protectedTileIds`), 토키 조건부 예지(`futureDraws` 1~3순, 12,000/32,000점 차 확장), CPU 합법 깡 활용 및 E5 계약 검증(`tests/ability-e5.test.ts`) 추가

## 0.13.0 (2026-12-14)
- 능력 확장 E4: 배패·완성 목표·국간 기록 캐릭터 8명(C11 카나·C13 유미·C15 카오리·C21 아라타·C23 류카·C33 테루·C35 타카미·C41 하루에) 도입, `waitPatternSets`(아라타 7종 통패 대기)·`openingHandGoal`·`abandon_goal`·`targetGoal` 관측·`updateTeruChain`(기본점 비교 연쇄)·`takamiHarvest`(첫 버림패 종류 기록·오라스 1회 수확) 추가 및 E4 계약 검증(`tests/ability-e4.test.ts`) 완료

## 0.12.0 (2026-12-14)
- 능력 확장 E3: 정보·반응 권한 캐릭터 6명(C04 히사·C05 마코·C06 토오카·C10 미호코·C12 미하루·C14 모모코) 도입, `beforeCallResponse`(모모코 스텔스·후리텐 전이·노도카 면역)·`observation`(텐파이/위험패/손패 수종 분포) 권한 분리·`liveWallWinningCountAtMost`·`riichiIppatsuHighValue`·`openingHandSuitFocus` 추가, 미하루 위험패 재확인 UI 및 E3 계약 검증(`tests/ability-e3.test.ts`) 추가

## 0.11.0 (2026-12-14)
- 능력 확장 E2: 사건·지속 상태·타가 쯔모 캐릭터 9명(C02 노도카·C03 유키·C09 쥰·C20 쿠로·C22 아코·C34 스미레·C36 세이코·C40 야에·C43 케이) 도입, `eventTrigger`·`beforeRinshanDraw`·타가/선두 쯔모 개입·파생 부로 수 조건·또이츠 배패·공개 상태 배지 및 E2 계약 검증(`tests/ability-e2.test.ts`) 추가

## 0.10.0 (2026-12-14)
- 능력 확장 E1: 무능력 7명(C08 하지메·C26 이즈미·C27 히로코·C29 요시코·C30 히토미·C38 토모키·C39 사토미) 및 상시·배패·부정 보정 4명(C16 야스코·C19 유우·C25 세라·C42 쿄타로) 도입, `beforeOpeningDeal` 배패 품질 연산·`effectiveDraw`·`uselessDraw`·`tilePredicate`(적5 실물 구분) 추가, 시작 화면 캐릭터 목록 스크롤 UI 및 E1 계약 검증(`tests/ability-e1.test.ts`) 추가

## 0.9.1 (2026-12-14)
- 능력 확장 E0 기반 이관: 외부 능력 카탈로그(`src/data/ability-catalog.json`)·단일 출처 스키마 검증 및 JSON Schema(`schemas/ability-catalog.schema.json`)·단계별 레시피 실행기(`src/engine/abilities/`) 도입, 기존 네 능력(수집가·염색가·쌍둥이·파수꾼) 동일성 보존 이관, CPU 정책·저장 카탈로그 스냅샷·UI 카탈로그 연동 및 헤드리스 플레이 CLI(`src/engine/play-session.ts`, `scripts/play-cli.ts`) 추가 (#24)

## 0.9.0 (2026-12-14)
- 부로 미리보기·반응형 화면 채움·입체 패산 및 부로 각도 개선: 치·퐁·깡 선택 시 3~4패 조합 카드 미리보기(`src/components/MeldView.tsx`), 뷰포트 크기에 맞춰 영역을 채우는 유동 레이아웃(`100dvh`·`clamp()`), 상하·좌우 입체 2단 패산 및 왕패 도라 매립, 우는 패 90° 회전·가깡 적층·안깡 뒷면 표현 개선 (#12)

## 0.8.0 (2026-12-14)
- 실제 작탁 비주얼 및 사운드 효과 적용: 내 자리 기준 3D 마작탁 테두리·펠트, 4면 2단 패산 및 왕패, 상대 3석 입체 뒷면 손패, 좌석별 회전 6열 버림패 강·리치봉·중앙 디지털 나침반 점수판, CC0 벡터 패 도안(`public/tiles/*.svg`)·CC0 효과음(`public/sounds/*.wav` + `src/audio/sound-effects.ts`, `효과음` 토글) 및 출처 문서(`CREDITS.md`) 추가 (#11)

## 0.7.0 (2026-12-14)
- 인기 마작 게임(작혼·마작일번가·리치 시티) 기준 인터페이스 개선: 4좌석 탁 배치·6열 버림패 강·리치봉·실제 도라 안내, 원클릭 타패 기본 적용(2클릭 전환 가능), 초보자 가이드(버림패 호버 시 대기패·남은 매수·역 유무·유효패·효율 추천·리치 안전도 미리보기, 치·퐁·깡·넘기기 상황별 조언, 패 이름 표기 옵션, 역·규칙 도움말 모달) 및 `src/engine/beginner-hints.ts` 단위·Playwright 검증 추가 (#10)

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
