/**
 * pwa/install-bar-signal.ts — 홈 상단 설치 바(#586) 세션 메모리 신호. 저장소(localStorage·sessionStorage)는 쓰지 않는다.
 * 닫기는 '이번 방문만 숨김'(새로고침하면 다시 보임). 바가 보이는 동안 첫 저장·재방문 카드는 같은 자리를 피해 양보한다.
 */
let closed = false;
let visible = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function closeInstallBar(): void {
  if (closed) return;
  closed = true;
  emit();
}

/** 바가 실제로 보이는 동안 true — InstallNudge가 중복 노출을 피하는 신호 */
export function setInstallBarVisible(v: boolean): void {
  if (visible === v) return;
  visible = v;
  emit();
}

export const getInstallBarClosed = () => closed;
export const getInstallBarVisible = () => visible;

export function subscribeInstallBar(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** 테스트 전용 */
export function __resetInstallBarForTest(): void {
  closed = false;
  visible = false;
  listeners.clear();
}
