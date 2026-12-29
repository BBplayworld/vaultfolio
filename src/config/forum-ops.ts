// 종목 이야기 운영 상수(#616, CEO B안) — 비밀값·사용자 데이터 0. 팀이 1줄 PR → 승인 → 머지 → 배포로 바꾼다(env·Redis 비밀 없이 운영).
// 끄기 우선순위: env FORUM_AI_ENABLED=off ∨ 이 파일 FORUM_AI_ON=false ∨ Redis forum:ai:paused ∨ 서버 자동 정지 → 하나라도 해당하면 꺼짐.

/** false로 바꾸면 feed가 paused:true를 돌려주고 cron은 생성 0 (배포 완료 즉시) */
export const FORUM_AI_ON = true;

/** 단건 숨김 — 점검에서 위반 글을 찾았을 때 글 id(`YYYY-MM-DD-persona`)를 1줄 추가한다. feed 응답에서 빠진다 */
export const FORUM_HIDDEN_POST_IDS: string[] = [];

/** 자동 정지(`forum:ai:autopause={date}`) 재개 — 이 날짜(YYYY-MM-DD)가 정지 날짜보다 뒤면 재개. null이면 정지 유지 */
export const FORUM_AI_RESUME_AFTER: string | null = null;

// ── 사람 글(1-b, 5.279) 운영 상수 — 1-a와 따로 둔다. 비밀값·사용자 데이터 0 ──

/** 쓰기(글·댓글·신고·삭제) 전체 스위치. 머지 값 true — 공개 쓰기는 FORUM_AUDIENCE가 막고 audit·preview에만 적용된다. false여도 읽기는 정상 */
export const FORUM_WRITE_ON = true;

/** 쓰기 자동 정지(`forum:u:autopause`) 재개 — 이 날짜(YYYY-MM-DD)가 정지 날짜보다 뒤면 재개. null이면 정지 유지 */
export const FORUM_WRITE_RESUME_AFTER: string | null = null;

/** 운영 복구 — 자동 숨김·`FORUM_HIDDEN_POST_IDS`보다 우선한다. HIDDEN에 같은 id가 있으면 테스트가 실패하므로 같은 PR에서 정리한다 */
export const FORUM_RESTORED_POST_IDS: string[] = [];

/** 쓰기 데드맨 스위치(A9) — KST ISO 시각(예: "2026-12-30T09:00:00+09:00"). 쓰기·댓글·신고는 FORUM_WRITE_ON && 지금 < 이 시각일 때만 받는다.
 * 값이 없거나 형식이 틀리거나 지났으면 쓰기만 정지(읽기·1-a feed·push cron 영향 0). 점검을 마친 정기 실행이 매일 지금+36h로 연장하는 1줄 PR을 낸다 */
export const FORUM_WRITE_UNTIL: string | null = "2027-01-06T00:00:00+09:00"; // 5.280 PR 값 — 머지 직전 머지 시각 +36h로 갱신(preview 검증용 임시 기한)

/** 이야기 공개 범위(5.280, 대표 결정 12-29) — 'team'이면 사용자 화면(입구·이야기 화면)·공개 쓰기·공개 feed 0, `?story-audit=1` 팀 실측(`forum:audit:*` 격리)만 동작.
 * 오픈은 이 값을 'public'으로 바꾸는 1줄 PR(대표 승인). 머지 값은 'team' */
export const FORUM_AUDIENCE: "team" | "public" = "team";

/** 팀 실측 기한(KST ISO). 지나면 audit 요청은 404. 오픈 PR에서 null */
export const FORUM_AUDIT_UNTIL: string | null = "2027-01-06T00:00:00+09:00"; // 5.280 PR 값 — 머지 직전 머지 시각 +7일로 갱신
