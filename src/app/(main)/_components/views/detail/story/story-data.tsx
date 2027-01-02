"use client";

// 이야기 데이터 훅·쓰기 액션(5.280) — 이야기 화면에 들어왔을 때만 story-feed를 부른다(홈·상세·주식 진입 요청 증가 0).
// 자산 데이터를 받지 않는다: 쓰기 입력은 compose 어댑터가 만든 `Attach`·본문·주제뿐. 서버 오류는 코드 → 문구(codeMessage)로만 보인다.
import { useCallback, useEffect, useRef, useState } from "react";
import { isPreviewEnv } from "@/lib/cloud-sync/config";
import { isTrialMode } from "@/lib/trial/trial-mode";
import { storyAuditQuery } from "@/lib/forum/story/audit-flag";
import { buildComment, buildDelete, buildPost, buildReport, fetchStoryFeed, postWrite, type WriteOutcome } from "@/lib/forum/story/client";
import type { ReportReason, Topic } from "@/lib/forum/story/constants";
import { deriveThreadKeys, ensureIdentity, newThreadId, readIdentity } from "@/lib/forum/story/identity";
import type { Attach, StoryFeed } from "@/lib/forum/story/types";

export type FeedState = { status: "loading" } | { status: "error" } | { status: "ready"; feed: StoryFeed };
const SAMPLE_FEED: StoryFeed = { paused: false, writeOn: false, priority: false, posts: [] };

/** 전송 뒤 AI 댓글이 보이도록 다시 읽는 시점 — 한 번씩만(주기 갱신 아님) */
export const AFTER_WRITE_MS = [6_000, 20_000] as const;
export const scheduleAfterWrite = (read: () => void): (() => void) => {
  const timers = AFTER_WRITE_MS.map((ms) => setTimeout(read, ms));
  return () => timers.forEach(clearTimeout);
};

/** 피드 읽기 — 체험(예시 금고)은 네트워크 없이 빈 예시 상태, 쓰기 0 */
export function useStoryFeed(): { state: FeedState; reload: () => void; afterWrite: () => void } {
  const [state, setState] = useState<FeedState>(() => (isTrialMode() ? { status: "ready", feed: SAMPLE_FEED } : { status: "loading" }));
  const [n, setN] = useState(0);
  useEffect(() => {
    if (isTrialMode()) return;
    let live = true;
    void fetchStoryFeed(storyAuditQuery()).then((f) => { if (live) setState((cur) => (f ? { status: "ready", feed: f } : cur.status === "ready" ? cur : { status: "error" })); });
    return () => { live = false; };
  }, [n]);
  const reload = useCallback(() => setN((x) => x + 1), []);
  // preview만: 화면을 열어 둔 채 AI 글·댓글이 붙는지 확인할 수 있게 60초마다 다시 읽는다(보이는 탭만)
  useEffect(() => {
    if (!isPreviewEnv() || isTrialMode()) return;
    const t = window.setInterval(() => { if (!document.hidden) reload(); }, 60_000);
    return () => window.clearInterval(t);
  }, [reload]);
  // 글·댓글 전송 직후: 지금 한 번 + 6초·20초 뒤 캐시를 건너뛰어 읽는다. 상태를 비우지 않아 스크롤·입력은 그대로, 화면을 벗어나면 취소
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => () => cancel.current?.(), []);
  const afterWrite = useCallback(() => {
    reload();
    if (isTrialMode()) return;
    cancel.current?.();
    cancel.current = scheduleAfterWrite(() => {
      void fetchStoryFeed(storyAuditQuery(), true).then((f) => { if (f) setState({ status: "ready", feed: f }); });
    });
  }, [reload]);
  return { state, reload, afterWrite };
}

/** 내 글 해시 집합 — 피드의 글·댓글 `h`와 이 기기 seed에서 글마다 다시 계산한 값을 대조한다(내 글 목록은 어디에도 저장하지 않는다) */
export function useMineHashes(threadIds: string[]): Set<string> {
  const [mine, setMine] = useState<Set<string>>(new Set());
  const key = threadIds.join(",");
  const idsRef = useRef(threadIds);
  idsRef.current = threadIds;
  useEffect(() => {
    let live = true;
    const id = readIdentity(); // 읽기만 — 키를 만들지 않는다
    if (!id) { setMine(new Set()); return; }
    void Promise.all(idsRef.current.map((t) => deriveThreadKeys(id.seed, t).then((k) => k.h))).then((hs) => { if (live) setMine(new Set(hs)); }).catch(() => {});
    return () => { live = false; };
  }, [key]);
  return mine;
}

export const writeEnvLabel = (): "preview" | "audit" | null => (isPreviewEnv() ? "preview" : storyAuditQuery() ? "audit" : null);

/** 쓰기 액션 — 기기 키는 미리보기 단계에 들어갈 때 처음 만든다(ensureIdentity는 이 객체 안에서만 호출) */
export const storyActions = {
  /** 미리보기 진입 — 이 글의 id와 닉네임 해시를 미리 정한다(올리기에서 같은 id를 쓴다). 기기 키는 여기서 처음 만들어진다(로컬만) */
  async prepare(): Promise<{ threadId: string; h: string }> {
    const threadId = newThreadId();
    return { threadId, h: (await deriveThreadKeys(ensureIdentity().seed, threadId)).h };
  },
  async post(a: { threadId: string; topic: Topic; body: string; attach?: Attach; nick?: string }): Promise<WriteOutcome> {
    if (isTrialMode()) return { ok: false, status: 0, code: "write-off" };
    return postWrite(await buildPost(ensureIdentity().seed, a, Date.now(), a.threadId), storyAuditQuery());
  },
  async comment(a: { threadId: string; body: string; nick?: string }): Promise<WriteOutcome> {
    if (isTrialMode()) return { ok: false, status: 0, code: "write-off" };
    return postWrite(await buildComment(ensureIdentity().seed, a), storyAuditQuery());
  },
  async report(a: { threadId: string; targetId: string; reason: ReportReason }): Promise<WriteOutcome> {
    if (isTrialMode()) return { ok: false, status: 0, code: "write-off" };
    return postWrite(await buildReport(ensureIdentity().seed, a), storyAuditQuery());
  },
  async remove(a: { threadId: string; targetId: string }): Promise<WriteOutcome> {
    if (isTrialMode()) return { ok: false, status: 0, code: "write-off" };
    return postWrite(await buildDelete(ensureIdentity().seed, a), storyAuditQuery());
  },
};
