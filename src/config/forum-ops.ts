// 종목 이야기 운영 상수(#616, CEO B안) — 비밀값·사용자 데이터 0. 팀이 1줄 PR → 승인 → 머지 → 배포로 바꾼다(env·Redis 비밀 없이 운영).
// 끄기 우선순위: env FORUM_AI_ENABLED=off ∨ 이 파일 FORUM_AI_ON=false ∨ Redis forum:ai:paused ∨ 서버 자동 정지 → 하나라도 해당하면 꺼짐.

/** false로 바꾸면 feed가 paused:true를 돌려주고 cron은 생성 0 (배포 완료 즉시) */
export const FORUM_AI_ON = true;

/** 단건 숨김 — 점검에서 위반 글을 찾았을 때 글 id(`YYYY-MM-DD-persona`)를 1줄 추가한다. feed 응답에서 빠진다 */
export const FORUM_HIDDEN_POST_IDS: string[] = [];

/** 자동 정지(`forum:ai:autopause={date}`) 재개 — 이 날짜(YYYY-MM-DD)가 정지 날짜보다 뒤면 재개. null이면 정지 유지 */
export const FORUM_AI_RESUME_AFTER: string | null = null;
