import { getCharacterPlan, type CharacterId, type SeatObservation } from '../engine';

export const SEAT_NAMES = ['나', '하가 (CPU 1)', '대면 (CPU 2)', '상가 (CPU 3)'] as const;
export const SEAT_POSITIONS = ['나', '하가', '대면', '상가'] as const;

export function formatSeatName(obs: SeatObservation, seat: 0 | 1 | 2 | 3): string {
  if (!obs.abilityEnabled) return SEAT_NAMES[seat];
  const characterId = obs.seats[seat].characterId;
  if (characterId === 'none') return SEAT_NAMES[seat];
  return `${getCharacterMeta(characterId).name} (${SEAT_POSITIONS[seat]})`;
}

export function getCharacterMeta(charId: CharacterId): { readonly name: string; readonly summary: string } {
  const plan = getCharacterPlan(charId);
  return {
    name: plan?.name ?? charId,
    summary: plan?.summary ?? '',
  };
}

export function formatSuitKo(suit: 'm' | 'p' | 's'): string {
  return suit === 'm' ? '만수' : suit === 'p' ? '통수' : '삭수';
}

export function formatPublicAbility(seat: SeatObservation['seats'][number]): string {
  const name = getCharacterMeta(seat.characterId).name;
  const tags: string[] = [];
  if (seat.copiedCharacterId !== null) {
    tags.push(`복사: ${getCharacterMeta(seat.copiedCharacterId).name}`);
  }
  if (seat.declaredSuit !== null) {
    tags.push(`${formatSuitKo(seat.declaredSuit)}(${seat.remainingCharges ?? 0}회)`);
  }
  if (seat.roundTier !== null) {
    tags.push(`구면 ${seat.roundTier}단계`);
  }
  if (seat.wonLastRound) {
    tags.push('화료 반동');
  }
  if (seat.sealChargesRemaining !== null) {
    tags.push(`봉인 잔여 ${seat.sealChargesRemaining}`);
  }
  if (seat.sealedTargetSeat !== null) {
    tags.push(
      `표적: ${SEAT_POSITIONS[seat.sealedTargetSeat]}${seat.sealedTargetAttempted ? '(시도 감지)' : ''}`
    );
  }
  if (seat.roundWaveState !== null) {
    const waveLabel = seat.roundWaveState === 'high' ? '호조' : seat.roundWaveState === 'low' ? '저조' : '보통';
    tags.push(`파도: ${waveLabel}`);
  }
  if (seat.duelTargetSeat !== null && seat.duelRemainingDraws > 0) {
    tags.push(`듀얼: ${SEAT_POSITIONS[seat.duelTargetSeat]}(${seat.duelRemainingDraws}회)`);
  }
  if (seat.awakenedRemainingHands > 0) {
    tags.push(`각성 ${seat.awakenedRemainingHands}국`);
  }
  if (seat.tabooBroken) {
    tags.push('금기 깨짐');
  }
  if (seat.counterAttackActive) {
    tags.push('반격 대기');
  }
  if (seat.postCallBoostActive) {
    tags.push('부로 강화');
  }
  if (seat.targetingLeader) {
    tags.push('선두 조준');
  }
  if (seat.teruChainCount > 0) {
    tags.push(`연쇄 ${seat.teruChainCount}`);
  }
  if (seat.takamiSeedCount > 0) {
    tags.push(`씨앗 ${seat.takamiSeedCount}종`);
  }
  if (seat.sealedThisRound) {
    tags.push('봉인됨');
  }
  if (seat.haiteiReserved) {
    tags.push('해저 예약');
  }
  if (seat.teamReservationActive) {
    tags.push('릴레이 예약');
  }
  return tags.length > 0 ? `${name} · ${tags.join(' · ')}` : name;
}
