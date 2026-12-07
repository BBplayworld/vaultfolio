/**
 * asset/storage-copy.ts (#534, 5.247)
 * 저장 데이터 읽기 내성 안내 문구 S1~S6 — 대표 확정본(5.247-copy.md). 보안·데이터 문구이므로 글자 단위로 바꾸지 않는다.
 * 문구는 한 곳(이 파일)에만 둔다. 사용처: storage-notice-band(S1·S3)·unreadable-screen(S2)·import-confirm-host(S4')·cloud-sync-provider(S5)·preserve-failed-host(S6)
 */

// S1 — 일부 자산을 이 앱 버전에서 볼 수 없을 때(홈 상단 띠)
export const S1_TITLE = "일부 자산은 안전하게 보관 중이에요";
export const s1Body = (n: number) => `이 앱에서 아직 볼 수 없는 자산 ${n}건이 있어요. 새로고침하면 다시 보일 수 있어요.`;
export const S1_ACTION = "새로고침";
export const S1_CLOSE_LABEL = "안내 닫기";

// S2 — 저장된 자산을 전부 읽지 못할 때(전체 화면)
export const S2_TITLE = "자산은 안전하게 보관하고 있어요";
export const S2_BODY = "지금은 화면에 불러오지 못했어요. 새로고침하면 대부분 바로 해결돼요.";
export const S2_ACTION = "새로고침";
export const S2_SECONDARY = "백업 파일에서 불러오기";
// R4(5.247 qa) — S2 화면의 원문 내려받기 입구 버튼 라벨(S2 확정 문구 범위 밖 신규 라벨, 확인 필요)
export const S2_DOWNLOAD = "보관 중인 데이터 내려받기";
export const S2_FOOT = "새로고침으로 해결되지 않으면 '데이터 가져오기'로 백업 파일을 불러올 수 있어요. 지금 보관 중인 자산은 지우지 않아요.";

// S3 — 기기 간 동기화를 쉬는 중일 때(동기화 메뉴 상태 + 띠)
export const S3_TITLE = "동기화를 잠시 쉬고 있어요";
export const S3_BODY = "이 기기의 자산은 그대로 안전해요. 다른 기기의 자산을 보호하려고 보내기를 멈췄어요. 새로고침하면 이어져요.";
export const S3_ACTION = "새로고침";
export const S3_MENU_STATUS = "일시 중지";

// S4' — 가져오기 확인창에 읽지 못한 자산이 있을 때 추가 문단
export const s4Body = (n: number) => `이 앱에서 볼 수 없는 자산 ${n}건은 따로 안전하게 보관해 둘게요. 백업을 가져온 뒤에도 지우지 않아요.`;

// S5 — 다른 기기에서 자산이 모두 비어 왔을 때(pull 확인창)
export const S5_TITLE = "다른 기기의 자산이 비어 있어요";
export const S5_BODY = "이 기기의 자산은 아직 바꾸지 않았어요. 정말 그렇게 맞춰도 되는지 확인해 주세요. 맞추기 전에 지금 자산은 따로 보관해 둘게요.";
// S5b — 원격에 새 항목이 있지만 이 기기의 동기화 항목이 하나도 안 남을 때(본문은 S5와 같다). 대표 확정본 밖 신규 문구
export const S5B_TITLE = "다른 기기의 자산이 모두 바뀌어 있어요";
export const S5B_APPLY = "다른 기기와 맞추기";
export const S5_KEEP = "이 기기 자산 유지";
export const S5_APPLY = "비운 상태로 맞추기";

// S6 — 보관 복사에 실패했을 때(가져오기·S5 맞추기 공통)
export const S6_TITLE = "보관본을 만들지 못했어요";
export const S6_BODY = "자산은 그대로 두었어요. 먼저 지금 데이터를 파일로 내려받아 두면 안전하게 이어갈 수 있어요.";
export const S6_ACTION = "지금 데이터 내려받기";
export const S6_CLOSE = "닫기";

// S6 내려받기 실패 토스트(ui-review 3)
export const S6_DOWNLOAD_FAIL = "내려받지 못했어요. 자산은 그대로 두었어요.";
