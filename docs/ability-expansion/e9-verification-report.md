# E9 전체 통합 검증 및 PvC 플레이 평가 보고서

## 1. 구현 캐릭터·무능력 캐릭터·기존 네 능력 목록

- **카탈로그 총원**: 48종 (`none` 1종 + 기존 네 능력 4종 + 신규 확장 캐릭터 C01~C43 43종)
- **기존 네 능력 (E0 이관)**: `collector`(수집가), `painter`(염색가), `twins`(쌍둥이), `sentinel`(파수꾼)
- **무능력 7명 (E1, 컴파일된 실행 규칙 0개로 구현 완료와 구별)**:
  - `c08_hajime`(C08), `c26_izumi`(C26), `c27_hiroko`(C27), `c29_yoshiko`(C29), `c30_hitomi`(C30), `c38_tomoki`(C38), `c39_satomi`(C39)
- **능력 구현 36명 (E1~E8)**:
  - E1(4명): `c16_yasuko`, `c19_yuu`, `c25_sera`, `c42_kyotaro`
  - E2(9명): `c02_nodoka`, `c03_yuki`, `c09_jun`, `c20_kuro`, `c22_ako`, `c34_sumire`, `c36_seiko`, `c40_yae`, `c43_kei`
  - E3(6명): `c04_hisa`, `c05_mako`, `c06_touka`, `c10_mihoko`, `c12_miharu`, `c14_momoko`
  - E4(8명): `c11_kana`, `c13_yumi`, `c15_kaori`, `c21_arata`, `c23_ryuka`, `c33_teru`, `c35_takami`, `c41_harue`
  - E5(3명): `c01_saki`, `c07_koromo`, `c24_toki`
  - E6(3명): `c18_shizuno`, `c28_kirame`, `c37_awai`
  - E7(2명): `c31_mairu`, `c32_himeko` (`teamOnly: true`)
  - E8(1명): `c17_maho`

## 2. 카탈로그·기존 네 능력·신규 43명 계약 검증 결과

- `tests/ability-e9-integration.test.ts`에서 `C01`~`C43`의 `refId` 누락·중복 0건 및 무능력 7명(실행 규칙 0개·복사 정책 없음)과 구현 36명(실행 규칙 1개 이상 또는 복사 풀 정책 보유)의 구분을 확인했습니다.
- 47명 전원(신규 43명 + 기존 4명)을 4인 12조로 편성해 실제 동풍전 대국을 완주시키고, 모든 대국에서 **패산+손패+버림패+부로 = 136장**, **4인 점수+공탁 = 100,000점**, `replayMatch` 결정론적 재현을 확인했습니다.
- 동일 캐릭터 4인 미러전(`4×c17_maho`, `4×c37_awai`, `4×c07_koromo`, `4×c28_kirame`), 억제·예약·스텔스·생존 교차전(`c18_shizuno × c07_koromo × c14_momoko × c28_kirame`), 단체전 릴레이 3차전(`c31_mairu → c32_himeko → c17_maho`) 400,000점 보존 및 `parseSavedMatch` 스냅샷 역직렬화 호환을 모두 통과했습니다.

## 3. 헤드리스 PvC 플레이 및 규칙·불변식 검증 요약

- E0~E9 전체 단위·통합 스위트(`tests/ability-e0-contract.test.ts` ~ `tests/ability-e9-integration.test.ts`, `tests/ability-mode.test.ts`, `tests/match-engine.test.ts`, `tests/hand-scoring.test.ts`, `tests/cpu-and-hanchan.test.ts`, `tests/beginner-hints.test.ts`)가 무한 루프나 상태 불일치 없이 완주했습니다.
- 무능력 7명은 동일 시드·CPU 정책에서 `none`과 기계적 결과가 일치하고, 능력전 비활성화 상태는 일반전과 패 이동·정산이 동일함을 확인했습니다.

## 4. Playwright 실화면 검증 결과

- `npm run verify:browser` (`scripts/verify-browser.mjs`) 실행으로 데스크톱·모바일 뷰포트, 마우스/키보드 조작, 중단·재개 저장, 능력전 실화면 렌더링이 정상 동작함을 확인했습니다.

## 5. 기존 동작·밸런스 변경 내역

- 기존 네 능력(`collector`, `painter`, `twins`, `sentinel`)의 기계적 규칙과 난수 분리 원칙을 보존하며 외부 레시피로 이관했습니다.
- E6·E7·E8에서 추가된 억지력(`suppressDrawEffect`), 론 바닥 보호(`ronPaymentFloorProtection`), 팀 릴레이 예약(`teamReservations`), 능력 복사(`copiedCharacterId`)는 모두 각 캐릭터의 국 내/국 간 불변식(136장·100,000점/400,000점) 안에서 동작합니다.

## 6. 남은 한계와 후속 과제

- C01~C43 개별 캐릭터의 장기 다수 시드(예: 수백 판 단위) 승률·방총률 편차에 따른 미세 수치 튜닝은 향후 밸런스 패치 시 카탈로그(`src/data/ability-catalog.json`) 수치 조정만으로 독립 반영할 수 있습니다.
