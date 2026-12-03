// 보안 안내 문구 단일 출처(#61) — 웰컴 보안 상세·앱가이드 보안 목록·동기화 메뉴·스크린샷 업로드 박스가 참조한다.
// 텍스트만 둔다(React·아이콘 import 없음). 보안 사실 목록 아이콘은 SecurityFactList가 둔다.

// 동기화 암호화 설명 — 실제 방식 기준(대표 지시 4.38): 기기에서 AES-256-GCM으로 암호화한 뒤 전송(종단간 암호화).
// 문구는 "기기에서 암호화"만 말하고 서버 역할 나열·"아무것도 나가지 않는다" 단정은 하지 않는다(스크린샷 AI 전송과 모순 금지).
// 동기화 설명 문장은 이 블록에만 둔다 — 바꿀 때는 블록만 교체
const DEVICE_ENCRYPTION_COPY = {
  syncCardTitle: "기기에서 암호화하는 동기화",
  // '저장·전송' 가운뎃점 앞뒤 \u2060(WORD JOINER) — "저장· / 전송" 줄바꿈 방지(C25)
  syncCardDesc: "동기화를 켜면 자산을 이 기기에서 암호화한 뒤 보내요(종단간 암호화). 금고 암호는 저장\u2060·\u2060전송되지 않아요.",
  adminCardDesc: "동기화한 자산은 기기에서 암호화돼 관리자도 내용을 알 수 없어요. 금고 암호를 잊으면 복구할 수 없어요.",
  appGuideDesc: "자산은 내 기기에 저장되고, 동기화는 기기에서 암호화해 보호돼요(종단간 암호화).",
  syncMenuDesc: "동기화한 자산은 기기에서 암호화돼 관리자도 알 수 없어요. 금고 암호가 있어야 열 수 있어요.",
  // 보안 사실 ③(5.197 #408) — '알 수 없어요' 앞 '내용을' 필수(C26), '저장·전송' WORD JOINER(C25)
  factAdmin: "동기화한 자산은 관리자도 내용을 알 수 없어요. 금고 암호는 저장\u2060·\u2060전송되지 않아, 잊으면 복구할 수 없어요.",
} as const;

export type SecurityCopyId = "local" | "sync" | "admin";

/** 보안 특징 3개(id·제목·설명) — local desc는 /guide·SECURITY_FACTS①이 참조한다 */
export const SECURITY_COPY: readonly { id: SecurityCopyId; title: string; desc: string }[] = [
  { id: "local", title: "내 기기에 저장", desc: "자산 데이터는 동기화를 켜지 않는 한 이 기기의 브라우저에만 저장돼요." },
  { id: "sync", title: DEVICE_ENCRYPTION_COPY.syncCardTitle, desc: DEVICE_ENCRYPTION_COPY.syncCardDesc },
  { id: "admin", title: "관리자도 알 수 없어요", desc: DEVICE_ENCRYPTION_COPY.adminCardDesc },
];

/** 앱가이드 다이얼로그 설명 마지막 문장 */
export const APP_GUIDE_SECURITY_DESC = DEVICE_ENCRYPTION_COPY.appGuideDesc;

/** 기기 동기화 메뉴 설명 마지막 문장 */
export const SYNC_MENU_SECURITY_DESC = DEVICE_ENCRYPTION_COPY.syncMenuDesc;

/** 스크린샷 업로드 박스 고지(주식·코인·현금·대출 4곳 공용) */
export const SCREENSHOT_UPLOAD_NOTICE = "스크린샷은 AI 인식을 위해 전송돼요. 인식된 자산 값은 이 기기에 저장돼요.";

/** 비중 미리보기(/ratio) 업로드 고지 — 저장 전이라 SCREENSHOT_UPLOAD_NOTICE("기기에 저장")를 함께 쓰지 않는다 */
export const RATIO_PREVIEW_UPLOAD_NOTICE = "스크린샷은 AI 인식을 위해 전송돼요. 결과는 이 화면에만 보이고, 저장을 누를 때만 이 기기에 저장돼요.";

/** 보안 사실 4줄(5.197 #408) — 웰컴 `자세히 보기` 펼침과 앱가이드 보안 영역이 같은 목록을 렌더한다(SecurityFactList).
 *  ①은 SECURITY_COPY local desc, ②는 sync desc 첫 문장, ④는 SCREENSHOT_UPLOAD_NOTICE를 참조(복제 금지). ③만 새 문장 —
 *  '못 봐요/알 수 없어요' 앞에는 반드시 '내용을'(금고 id·암호문 크기·갱신 시각은 서버에 남는다, C26).
 *  '저장·전송' 가운뎃점 앞뒤 \u2060(WORD JOINER)로 줄바꿈 방지(C25) */
export const SECURITY_FACTS: readonly string[] = [
  SECURITY_COPY[0].desc,
  // ② sync desc 첫 문장 그대로(문장을 새로 쓰지 않고 잘라 쓴다)
  DEVICE_ENCRYPTION_COPY.syncCardDesc.slice(0, DEVICE_ENCRYPTION_COPY.syncCardDesc.indexOf(". ") + 1),
  DEVICE_ENCRYPTION_COPY.factAdmin,
  SCREENSHOT_UPLOAD_NOTICE,
];
