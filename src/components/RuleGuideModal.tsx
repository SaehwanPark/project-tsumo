import type { ReactElement } from 'react';
import { suitAndNumberToKind } from '../engine';
import { TileView } from './TileView';

interface RuleGuideModalProps {
  readonly onClose: () => void;
}

export function RuleGuideModal({ onClose }: RuleGuideModalProps): ReactElement {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="초보자 역·규칙 가이드">
      <div className="modal-card guide-modal">
        <div className="guide-header">
          <h2>초보자 마작 가이드 &amp; 필수 역 일람</h2>
          <button type="button" className="btn" onClick={onClose}>
            닫기
          </button>
        </div>

        <section className="guide-section">
          <h3>1. 이기는 기본 조건 (4몸통 + 1머리 + 역 1개 이상)</h3>
          <ul className="guide-list">
            <li>
              <strong>기본 형태:</strong> 패 14장으로 <strong>3장 묶음(몸통) 4개</strong> +{' '}
              <strong>같은 패 2장(머리) 1쌍</strong>을 만들면 화료(승리)합니다.
            </li>
            <li>
              <strong>역(役) 필수:</strong> 모양이 완성돼도 <strong>최소 1판 이상의 역</strong>이
              없으면 날 수 없습니다(도라만으로는 불가).
            </li>
            <li>
              <strong>울기(치·퐁·깡) 주의:</strong> 남의 패를 받아 울면(<em>부로</em>) 진행이
              빨라지지만, <strong>리치를 걸 수 없고</strong> 쓸 수 있는 역이 제한됩니다.
            </li>
            <li>
              <strong>후리텐:</strong> 내가 버린 패가 대기패에 포함되면{' '}
              <strong>론(남의 패로 나기)이 불가능</strong>하며, 쯔모(직접 뽑기)로만 날 수 있습니다.
            </li>
            <li>
              <strong>도라:</strong> 탁 중앙 도라 표시패의 <strong>다음 순서 패</strong>(예: 1만
              표시 → 2만이 도라)와 빨간 5패(적도라)는 화료 시 1판씩 보너스 점수를 줍니다.
            </li>
          </ul>
        </section>

        <section className="guide-section">
          <h3>2. 초보자가 가장 자주 쓰는 핵심 역</h3>
          <div className="yaku-guide-grid">
            <div className="yaku-guide-card">
              <div className="yaku-guide-title">
                <strong>리치 (1판 · 멘젠 전용)</strong>
                <span className="badge badge-riichi">추천</span>
              </div>
              <p>한 번도 울지 않고 텐파이(1장 남음)가 됐을 때 1,000점을 걸고 선언합니다.</p>
            </div>

            <div className="yaku-guide-card">
              <div className="yaku-guide-title">
                <strong>탕야오 (1판 · 울어도 가능)</strong>
                <span className="badge badge-ability">인기</span>
              </div>
              <p>1·9·자패 없이 2~8 숫자패로만 손패를 구성합니다.</p>
              <div className="yaku-example-tiles">
                {[2, 3, 4].map((n) => (
                  <TileView key={`m${n}`} kind={suitAndNumberToKind('m', n)} size="sm" />
                ))}
                {[5, 6, 7].map((n) => (
                  <TileView key={`p${n}`} kind={suitAndNumberToKind('p', n)} size="sm" />
                ))}
                {[3, 3].map((n, i) => (
                  <TileView key={`s${i}`} kind={suitAndNumberToKind('s', n)} size="sm" />
                ))}
              </div>
            </div>

            <div className="yaku-guide-card">
              <div className="yaku-guide-title">
                <strong>역패 (1판 · 울어도 가능)</strong>
                <span className="badge badge-ability">쉬움</span>
              </div>
              <p>삼원패(백·발·중)나 장풍(현재 바람)·자풍(내 바람) 패 3장을 모읍니다.</p>
              <div className="yaku-example-tiles">
                <TileView kind={suitAndNumberToKind('z', 5)} size="sm" />
                <TileView kind={suitAndNumberToKind('z', 5)} size="sm" />
                <TileView kind={suitAndNumberToKind('z', 5)} size="sm" />
                <TileView kind={suitAndNumberToKind('z', 7)} size="sm" />
                <TileView kind={suitAndNumberToKind('z', 7)} size="sm" />
                <TileView kind={suitAndNumberToKind('z', 7)} size="sm" />
              </div>
            </div>

            <div className="yaku-guide-card">
              <div className="yaku-guide-title">
                <strong>핑후 (1판 · 멘젠 전용)</strong>
              </div>
              <p>울지 않고 4몸통을 모두 연속 숫자(순자)로, 머리는 역패가 아닌 패로 만들고 양면 대기를 잡습니다.</p>
            </div>

            <div className="yaku-guide-card">
              <div className="yaku-guide-title">
                <strong>치또이츠 (2판 · 멘젠 전용)</strong>
              </div>
              <p>서로 다른 패 2장씩 총 7쌍을 모읍니다.</p>
            </div>

            <div className="yaku-guide-card">
              <div className="yaku-guide-title">
                <strong>혼일색 / 청일색 (2~6판)</strong>
              </div>
              <p>만·통·삭 중 한 종류 숫자패(+자패)로만 손패를 모읍니다. 울어도 2~5판으로 점수가 큽니다.</p>
            </div>
          </div>
        </section>

        <section className="guide-section">
          <h3>3. 조작 및 화면 도우미</h3>
          <ul className="guide-list">
            <li>
              <strong>원클릭 타패:</strong> 기본적으로 내 차례에 패를 한 번 클릭하면 바로 버립니다(상단{' '}
              <code>원클릭 타패</code> 버튼으로 2단계 확인 모드로 바꿀 수 있어요).
            </li>
            <li>
              <strong>실시간 버림패 힌트:</strong> 패 위에 마우스를 올리거나 방향키로 선택하면
              버렸을 때의 <strong>샨텐·유효패·대기패·남은 매수·위험도</strong>를 바로 보여 줍니다.
            </li>
            <li>
              <strong>키보드 조작:</strong> <code>←</code>/<code>→</code> 이동,{' '}
              <code>Enter</code>/<code>Space</code> 버리기, <code>Esc</code> 선택·리치 취소.
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
