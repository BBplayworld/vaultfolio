// 삭제 확인(window.confirm) 문구 단일 출처 — 대상 이름을 보여 무엇을 지우는지 알린다 (#455)
const FALLBACK = "이 항목";

/** 이름 trim 후 비면 따옴표 빈 쌍 대신 폴백("이 항목" 또는 지정 라벨). 묶음(count>=2)은 N개 모두 삭제 문구 */
export function deleteConfirmMessage(name: string | null | undefined, opts?: { count?: number; fallback?: string }): string {
  const n = (name ?? "").trim();
  const count = opts?.count ?? 1;
  if (count >= 2) return n ? `'${n}' ${count}개 모두 삭제할까요?` : `${opts?.fallback ?? FALLBACK} ${count}개 모두 삭제할까요?`;
  return n ? `'${n}' 삭제할까요?` : `${opts?.fallback ?? FALLBACK} 삭제할까요?`;
}
