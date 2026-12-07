"use client";

// 5.249(#538) [불러오기·복원하기] 하위 화면 2개 — 1단계 '어디서 불러올까요?'(출처 고르기), 2단계 미리보기(파일·보관본 공용).
// 비교·합계 계산은 lib/asset/archive-preview(순수 함수), 쓰기는 asset-storage.restoreArchivedEntry·applyImportedPayload — 이 파일은 표시와 배선만 한다.
import { useMemo, useRef } from "react";
import { ChevronLeft, ChevronRight, FileUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FoldPanel } from "@/components/ui/fold-panel";
import { ASSET_THEME, ENTER_VIEW, zClass } from "@/config/theme";
import { useAssetData, computeNetAsset } from "@/contexts/asset-data-context";
import { useRestoreApply } from "@/hooks/use-restore-apply";
import {
  archiveAssetCount, archiveReasonLabel, buildRestorePreview, formatArchiveTime, formatRelativeTime,
  previewSideFromArchive, previewSideFromCurrent, previewSideFromPayload, summaryChips,
  type PreviewItem, type PreviewSide, type RestorePreview,
} from "@/lib/asset/archive-preview";
import { collectLocalRaw, downloadArchivedRaw, getAssetData, getAssetReadStatus, isArchiveEntryReadable, readArchivedRaw, readImportFile, type ArchiveEntry } from "@/lib/asset/asset-storage";
import { formatNumberWithCommas, formatShortCurrency } from "@/lib/number-utils";
import { useRestoreFlowStore, type RestoreSource } from "@/stores/restore-flow-store";
import { MENU_COLUMN, MENU_DESC, MENU_ICON, MENU_LABEL, MENU_ROW, MENU_SECTION_LABEL } from "./menu-styles";

export const SECURITY_LINE_SOURCE = "이 기기에만 보관돼요. 서버로 보내지 않고, 복원도 이 기기 안에서 해요.";
export const SECURITY_LINE_PREVIEW = "서버를 거치지 않고 이 기기의 보관 상태에서 복원해요.";

const CHIP = "inline-flex h-6 items-center rounded-full bg-muted px-2.5 text-xs text-foreground whitespace-nowrap";

/** 지금 상태 + 계산 맥락 — 두 화면 공용(화면이 열릴 때 1회 읽는다) */
function useRestoreContext() {
  const { exchangeRates } = useAssetData();
  return useMemo(() => {
    const raw = collectLocalRaw();
    const now = previewSideFromCurrent(getAssetData(), getAssetReadStatus().pendingCount, raw.extras);
    const ctx = { rates: exchangeRates, netOf: (d: Parameters<typeof computeNetAsset>[0]) => computeNetAsset(d, exchangeRates).netAsset };
    return { now, ctx };
  }, [exchangeRates]);
}

function BackHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="flex items-center gap-1">
      <button type="button" onClick={onBack} aria-label="뒤로" data-testid="restore-back" className="tap-row -ml-2 inline-flex size-10 items-center justify-center rounded-full text-foreground/80 hover:text-foreground">
        <ChevronLeft className="size-6" aria-hidden />
      </button>
      <h2 className="text-lg font-bold">{title}</h2>
    </div>
  );
}

// ─── 1단계 ─────────────────────────────────────────────────────────────────
export function RestoreSourceScreen() {
  const { openPreview, close } = useRestoreFlowStore();
  const { now, ctx } = useRestoreContext();
  const fileRef = useRef<HTMLInputElement>(null);
  const entries = useMemo(() => readArchivedRaw(), []); // 최근 → 과거
  const cards = useMemo(() => entries.map((e) => {
    const side = previewSideFromArchive(e);
    const preview = side ? buildRestorePreview(now, side, ctx) : null;
    return { e, side, preview };
  }), [entries, now, ctx]);

  const onFile = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (fileRef.current) fileRef.current.value = ""; // 같은 파일 재선택 허용
    if (!file) return;
    try {
      const payload = await readImportFile(file);
      if (!previewSideFromPayload(payload, now.items.physicalAssets)) throw new Error("형식 오류");
      openPreview({ kind: "file", name: file.name, payload }, "source");
    } catch {
      toast.error("데이터 가져오기에 실패했습니다. 파일 형식을 확인해주세요."); // 기존 가져오기 오류 문구 — 1단계에 머문다
    }
  };

  return (
    <div data-testid="restore-step1" className={`${MENU_COLUMN} ${ENTER_VIEW}`}>
      <BackHeader title="어디서 불러올까요?" onBack={close} />
      <section>
        <button type="button" data-testid="restore-pick-file" className={MENU_ROW} onClick={() => fileRef.current?.click()}>
          <FileUp className={MENU_ICON} />
          <span className={`${MENU_LABEL} flex-1`}>백업 파일에서</span>
          <ChevronRight className="size-4 text-muted-foreground ml-auto shrink-0" />
        </button>
        <input ref={fileRef} type="file" accept="application/json" onChange={onFile} className="hidden" />
      </section>
      <section>
        <p className={MENU_SECTION_LABEL}>이 기기에 보관된 이전 상태</p>
        <p data-testid="restore-security-source" className="mb-3 px-1 text-sm text-muted-foreground text-pretty break-keep">{SECURITY_LINE_SOURCE}</p>
        {cards.length === 0 ? (
          <p data-testid="restore-archive-empty" className="rounded-xl bg-muted/40 px-6 py-5 text-center text-sm text-muted-foreground text-balance break-keep dark:bg-muted">
            동기화·가져오기로 바뀌기 직전 상태가 여기에 보관돼요. 최근 몇 개만 남아요.
          </p>
        ) : (
          <ul data-testid="restore-archive-list" className="flex flex-col gap-2">
            {cards.map(({ e, side, preview }, i) => {
              const chips = preview ? summaryChips(preview) : [];
              const reason = archiveReasonLabel(e);
              const partial = !side ? "읽을 수 없어요" : side.heldCount > 0 ? "일부 읽을 수 없어요" : "";
              const chipText = preview?.isSame ? "지금 상태와 같아요" : chips.map((c) => `${c.label} ${c.n}`).join(", ");
              return (
                <li key={e.at}>
                  <button
                    type="button"
                    data-testid={`restore-archive-card-${i}`}
                    aria-label={`${formatArchiveTime(e.at)}, ${reason}, 자산 ${side ? archiveAssetCount(side) : 0}건${chipText ? `, ${chipText}` : ""}`}
                    onClick={() => openPreview({ kind: "archive", at: e.at }, "source")}
                    className="tap tap-card flex min-h-18 w-full items-center gap-3 rounded-xl bg-card p-4 text-left shadow-xs hover:bg-accent dark:hover:bg-accent/60"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-base font-medium tabular-nums">{formatArchiveTime(e.at)}</span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatRelativeTime(e.at)}</span>
                      </div>
                      <p className={MENU_DESC}>
                        {reason}{side ? ` · 자산 ${archiveAssetCount(side)}건` : ""}
                        {partial && <span className={`${ASSET_THEME.warningText} font-medium`}> · {partial}</span>}
                      </p>
                      {preview && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {preview.isSame ? <span className={CHIP}>지금 상태와 같아요</span> : chips.map((c) => (
                            <span key={c.id} className={CHIP}>{c.label} <b className="ml-1 font-bold tabular-nums">{c.n}</b></span>
                          ))}
                        </div>
                      )}
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

// ─── 2단계 ─────────────────────────────────────────────────────────────────
const STATUS_LABEL = { removed: "사라져요", added: "생겨요", changed: "값이 달라요" } as const;

function ItemRow({ item }: { item: PreviewItem }) {
  const first = item.changes[0];
  return (
    <li data-testid="restore-item" className="flex min-h-14 items-start gap-2 px-4 py-3">
      <span className="w-16 shrink-0 pt-0.5 text-2xs font-semibold text-foreground">{STATUS_LABEL[item.status]}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{item.name}</p>
        <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
          <span className="mr-1.5 rounded bg-primary/10 px-1.5 py-0.5 text-2xs">{item.collLabel}</span>
          {first && <span>{first.label} {first.from} → {first.to}{item.changes.length > 1 ? ` 외 ${item.changes.length - 1}개` : ""}</span>}
        </p>
      </div>
      {item.status !== "changed" && <span className="shrink-0 pt-0.5 text-sm tabular-nums">{formatShortCurrency(item.amount)}</span>}
    </li>
  );
}

function NetBox({ label, value, basis, testId }: { label: string; value: number; basis: string; testId: string }) {
  return (
    <div data-testid={testId} className="rounded-lg bg-muted/40 p-3 dark:bg-muted">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5">
        <span className={`block text-base font-bold tabular-nums whitespace-nowrap ${ASSET_THEME.importantText}`}>{formatShortCurrency(value)}</span>
        <span className="block text-2xs text-muted-foreground">{basis}</span>
      </dd>
    </div>
  );
}

function PreviewBody({ preview }: { preview: RestorePreview }) {
  const head = preview.items.slice(0, 5);
  const rest = preview.items.slice(5);
  const chips = summaryChips(preview);
  return (
    <>
      <div role="group" aria-label="복원 미리보기 요약" className="flex flex-col gap-3 rounded-xl bg-card p-4">
        <dl className="grid grid-cols-2 gap-2">
          <NetBox testId="restore-networth-now" label="지금 순자산" value={preview.netNow} basis="지금 가격 기준" />
          <NetBox testId="restore-networth-then" label="그 상태 순자산" value={preview.netThen} basis="당시 가격 기준" />
        </dl>
        {preview.hasForeign && <p className="text-2xs text-muted-foreground">외화는 지금 환율로 계산했어요.</p>}
        {chips.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {chips.map((c) => <li key={c.id} data-testid={`restore-chip-${c.id}`} className={CHIP}>{c.label} <b className="ml-1 font-bold tabular-nums">{c.n}</b></li>)}
          </ul>
        )}
      </div>

      {preview.items.length > 0 && (
        <div className="overflow-hidden rounded-xl bg-card">
          <ul className="divide-y divide-border/40">
            {head.map((it) => <ItemRow key={it.key} item={it} />)}
          </ul>
          {rest.length > 0 && (
            <FoldPanel
              testId="restore-more"
              label={`${rest.length}건 더 보기`}
              buttonClassName="h-10 border-t border-border/40 px-4 text-sm font-semibold text-brand dark:text-indigo-300"
            >
              <ul className="divide-y divide-border/40 border-t border-border/40">
                {rest.map((it) => <ItemRow key={it.key} item={it} />)}
              </ul>
            </FoldPanel>
          )}
        </div>
      )}

      <div className="flex flex-col gap-1 px-1 text-xs text-muted-foreground">
        {preview.txLines.length > 0 && (
          <p data-testid="restore-tx-lines" className="tabular-nums">
            {preview.txLines.map((t, i) => <span key={t.coll} className="whitespace-nowrap">{i > 0 ? " · " : ""}{t.label} {t.now}건 → {t.then}건</span>)}
          </p>
        )}
        {preview.sideChanged && <p>함께 바뀌어요: 이름표·분류 표시·일별 기록</p>}
        {preview.heldThen > 0 && <p className={`${ASSET_THEME.warningText} text-pretty break-keep`}>읽지 못한 항목 {preview.heldThen}건 — 바꿔도 그대로 보존돼요</p>}
      </div>

      <FoldPanel testId="restore-detail" label={<span className="text-sm font-medium">자세히</span>} buttonClassName="min-h-12 rounded-xl bg-card px-4 tap-row" panelClassName="flex flex-col gap-3 pt-2">
        <div className="rounded-xl bg-card p-4">
          <p className="text-xs text-muted-foreground">입력한 값 기준(주식·코인은 매입금액)</p>
          <table data-testid="restore-kind-table" className="mt-2 w-full text-sm tabular-nums">
            <thead>
              <tr className="text-xs text-muted-foreground"><th scope="col" className="py-1 text-left font-medium">종류</th><th scope="col" className="py-1 text-right font-medium">지금</th><th scope="col" className="py-1 text-right font-medium">그 상태</th></tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {preview.kindTotals.map((k) => (
                <tr key={k.coll}>
                  <th scope="row" className="py-2 text-left font-normal">{k.label}</th>
                  <td className="py-2 text-right">{k.now === 0 ? "—" : formatShortCurrency(k.now)}</td>
                  <td className="py-2 text-right">{k.then === 0 ? "—" : formatShortCurrency(k.then)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {preview.groups.map((g) => (
          <div key={g.coll} className="overflow-hidden rounded-xl bg-card">
            <p className="px-4 pt-3 text-sm font-semibold text-muted-foreground">{g.label} · {g.items.length + g.sameCount}건</p>
            <ul className="divide-y divide-border/40">
              {g.items.map((it) => <ItemRow key={it.key} item={it} />)}
              {g.sameCount > 0 && <li className="px-4 py-3 text-sm text-muted-foreground">같아요 {formatNumberWithCommas(g.sameCount)}건</li>}
            </ul>
          </div>
        ))}
      </FoldPanel>
    </>
  );
}

export function RestorePreviewScreen() {
  const { source, back } = useRestoreFlowStore();
  const { now, ctx } = useRestoreContext();
  const { apply, busy } = useRestoreApply();

  const entry: ArchiveEntry | null = useMemo(() => (source?.kind === "archive" ? (readArchivedRaw().find((e) => e.at === source.at) ?? null) : null), [source]);
  const side: PreviewSide | null = useMemo(() => {
    if (!source) return null;
    if (source.kind === "file") return previewSideFromPayload(source.payload, now.items.physicalAssets);
    return entry ? previewSideFromArchive(entry) : null;
  }, [source, entry, now]);
  const preview = useMemo(() => (side ? buildRestorePreview(now, side, ctx) : null), [side, now, ctx]);
  if (!source) return null;

  const isArchive = source.kind === "archive";
  const readable = !!side && !!preview && (!isArchive || (entry !== null && isArchiveEntryReadable(entry)));
  const sourceLine = isArchive ? (entry ? `${formatArchiveTime(entry.at)} · ${archiveReasonLabel(entry)}` : "보관본을 찾을 수 없어요") : (source as Extract<RestoreSource, { kind: "file" }>).name;
  const download = () => { if (isArchive && !downloadArchivedRaw(source.at)) toast.error("파일로 내려받지 못했어요."); };

  return (
    <div data-testid="restore-step2" className={`${MENU_COLUMN} ${ENTER_VIEW}`}>
      <BackHeader title="복원 미리보기" onBack={back} />
      <div data-testid="restore-source" className="rounded-xl bg-card p-4">
        <p className="text-2xs text-muted-foreground">{isArchive ? "이 상태로 바꾸면" : "이 파일로 바꾸면"}</p>
        <p className="mt-0.5 truncate text-base font-semibold tabular-nums">{sourceLine}</p>
        {isArchive && <p data-testid="restore-security-preview" className="mt-2 text-xs text-muted-foreground text-pretty break-keep">{SECURITY_LINE_PREVIEW}</p>}
      </div>

      {!readable && (
        <p data-testid="restore-unreadable" className={`rounded-xl bg-card p-4 text-sm ${ASSET_THEME.warningText} text-pretty break-keep`}>
          이 보관본은 읽을 수 없어요. 파일로 내려받을 수 있어요.
        </p>
      )}
      {readable && preview && side && (preview.isSame ? (
        <div data-testid="restore-same" className="rounded-xl bg-card p-6 text-center">
          <p className="text-sm font-semibold">지금 상태와 같아요</p>
        </div>
      ) : <PreviewBody preview={preview} />)}

      <div className={`sticky bottom-0 ${zClass("hint")} -mx-3 flex flex-col gap-2 border-t border-border bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-border/60`}>
        {readable && (
          <Button type="button" variant="brand" size="lg" data-testid="restore-apply" className="h-11 w-full" disabled={busy || !!preview?.isSame} onClick={() => apply(source)}>
            {busy ? <><Loader2 className="size-4 animate-spin" aria-hidden />바꾸는 중…</> : "이 내용으로 바꾸기"}
          </Button>
        )}
        {isArchive && entry && (
          <Button type="button" variant="secondary" size="lg" data-testid="restore-download" className="h-11 w-full" onClick={download}>
            파일로 내려받기
          </Button>
        )}
      </div>
    </div>
  );
}
