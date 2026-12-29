// 팀 실측 진입 표식(5.280, spec 10b) — `?story-audit=1`로 들어오면 이 탭 메모리에만 켠다. 저장소·쿠키·해시 0이라 새로고침하면 꺼진다.
// 서버는 audience=team·기한 안에서만 audit 요청을 받는다(그 밖은 404) — 이 표식은 화면 노출만 정한다.
import { FORUM_AUDIENCE } from "@/config/forum-ops";

let auditOn = false;
/** 앱 시작 시 1회 — 주소창의 `story-audit=1`만 본다(값은 어디에도 저장하지 않는다) */
export function readAuditFlagFromLocation(search: string): void {
  try { if (new URLSearchParams(search).get("story-audit") === "1") auditOn = true; } catch { /* 무시 */ }
}
export const isAuditFlag = (): boolean => auditOn;
/** 테스트 전용 */
export function __setAuditFlagForTest(v: boolean): void { auditOn = v; }

/** 입구·화면 노출 — 공개 audience이거나 팀 실측 표식이 켜진 탭만. 팀 모드 일반 사용자에게는 DOM 0 */
export const storyVisible = (): boolean => FORUM_AUDIENCE === "public" || auditOn;
/** 서버 요청의 audit 질의 — 공개 audience에서는 절대 붙이지 않는다 */
export const storyAuditQuery = (): boolean => FORUM_AUDIENCE === "team" && auditOn;

// 모듈이 처음 읽힐 때 주소창을 1회 본다(앱 진입 시점) — SPA 이동으로 쿼리가 사라져도 표식은 이 탭 메모리에 남는다
if (typeof window !== "undefined") readAuditFlagFromLocation(window.location.search);
