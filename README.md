# 프로젝트: 쯔모

**운에도 개성이 있는 마작.** 브라우저에서 즐기는 4인 리치마작을 만듭니다.

먼저 CPU 세 명과 한 판을 끝까지 즐길 수 있는 일반전(동풍전·반장전)과, 첫 네 캐릭터(수집가·염색가·쌍둥이·파수꾼)를 골라 겨루는 능력전을 브라우저에서 바로 실행할 수 있습니다.

## 대국 화면

오른쪽 위 **대국 설정**에서 시점을 바꿀 수 있습니다. 기본 **입체 탁**은 내 손패를 크게 보여 주고, **평면 탁**은 네 방향의 버림패를 같은 크기로 보여 줍니다. 복기할 때도 선택한 시점을 유지합니다.

| 입체 탁 | 평면 탁 |
|---|---|
| ![동 1국 중반 입체 탁](docs/screenshots/perspective.jpg) | ![같은 패보의 평면 탁](docs/screenshots/flat.jpg) |

## 실행과 검증

```bash
npm install
npm run dev            # 브라우저 개발 서버
npm run build          # TypeScript strict 검사 + Vite 프로덕션 빌드
npm test               # Vitest 단위·계약·fast-check 속성 테스트
npm run verify:browser # Playwright 실화면(데스크톱/모바일·키보드/마우스·능력전) 검증
npm run balance        # 헤드리스 일반전/능력전 밸런스 비교 실험
```

## 문서

- [게임 기획과 일반전](docs/game-design.md) · 규칙과 한국어 화면
- [P0 확정 규칙 및 판정 예시](docs/rules-spec.md) · 미정 항목 확정안과 정산 예시
- [능력전과 캐릭터](docs/abilities.md) · 같은 배패에서 갈리는 선택
- [43명 능력 확장 설계](docs/ability-expansion/README.md) · 캐릭터 참조, 외부 레시피 엔진, 단계별 구현 이슈와 검증
- [엔진 설계와 검증](docs/engineering.md) · CPU, 패보, 확률과 밸런스
- [밸런스 비교 리포트](docs/balance-report.md) · 헤드리스 48대국 비교 결과
- [개발 순서와 완료 기준](docs/roadmap.md)

[개발 지침](AGENTS.md) · [변경 이력](CHANGELOG.md) · [애셋 출처](CREDITS.md)
