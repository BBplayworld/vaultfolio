// 삭제 확인(window.confirm) 문구 단일 출처 — 대상 이름을 보여 무엇을 지우는지 알린다 (#455)
const FALLBACK = "이 항목";

/** 이름 trim 후 비면 따옴표 빈 쌍 대신 폴백("이 항목" 또는 지정 라벨). 묶음(count>=2)은 N개 모두 삭제 문구 */
export function deleteConfirmMessage(name: string | null | undefined, opts?: { count?: number; fallback?: string }): string {
  const n = (name ?? "").trim();
  const count = opts?.count ?? 1;
  if (count >= 2) return n ? `'${n}' ${count}개 모두 삭제할까요?` : `${opts?.fallback ?? FALLBACK} ${count}개 모두 삭제할까요?`;
  return n ? `'${n}' 삭제할까요?` : `${opts?.fallback ?? FALLBACK} 삭제할까요?`;
}

/**
 * '모든 데이터 삭제' 다이얼로그의 백업 권유 문장(5.220) — 되돌릴 수 없음 문장 바로 뒤에 붙는다.
 * 백업 이력이 없고 동기화 미연결일 때만 '아직 백업하지 않았어요'로 강조(연결 기기는 클라우드 데이터가 남아 일반 문구).
 */
export function clearAllBackupHint(opts: { lastBackupAt: string | null; synced: boolean }): string {
  if (opts.lastBackupAt === null && !opts.synced) return "아직 백업하지 않았어요. 삭제하기 전에 '데이터 백업'으로 파일을 저장해 두세요.";
  return "필요하면 삭제하기 전에 '데이터 백업'으로 파일을 저장해 두세요.";
}
