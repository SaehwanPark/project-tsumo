# 프로젝트: 쯔모

**운에도 개성이 있는 마작.** 브라우저에서 즐기는 4인 리치마작을 만듭니다.

CPU 세 명과 동풍전 또는 반장전을 즐길 수 있습니다. **일반전**은 능력 없이 진행합니다. **능력전 (기타)**에서는 수집가·염색가·쌍둥이·파수꾼을, **능력전 (사키)**에서는 사키·아치가편 43명을 선택합니다.

사키에서는 **학교 선택**으로 명단을 좁힌 뒤 이름을 눌러 능력을 확인하세요. 학교를 바꾸면 첫 선수가 선택됩니다. 예를 들어 **아치가 여학원 → 마츠미 쿠로**를 고르면 표도라와 적5를 모을 수 있습니다. **CPU 캐릭터 설정**에서 같은 모드 안의 상대 세 명을 바꿀 수 있고 중복도 가능합니다.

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
