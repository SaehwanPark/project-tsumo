import { getCharacterPlan, type CharacterId, type SeatObservation } from '../engine';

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
