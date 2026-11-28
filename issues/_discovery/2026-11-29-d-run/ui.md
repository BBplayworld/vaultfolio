# D 실행 UI 품질 후보 (ui-designer, 2026-11-28)

- 기준: 운영 main `8408802d`(5.183 인증카드 다크 면 수정 포함). 임시 worktree에서 `next build --webpack`을 돌려 로컬로 확인했다(`?trial=1` 데모, 더보기 화면은 현금 1건 시드). 운영 접속 0회. worktree와 서버는 정리했다.
- 질문: 대표가 '다크 대비가 튄다'고 한 인증카드와 같은 문제, 즉 **팝업 틀(popover L\*15.9)보다 안쪽 면이 더 어두운 고도 역전**이 다른 화면에도 있는가. design-system §1.1의 다크 고도는 "bg < card < popover < muted < accent" 순서다.
- 결론: 있다. 3곳이며 **모두 다크에서만** 생긴다. 라이트는 정상이다. 같은 앱 안의 FAB 시트는 이미 올바른 방향(`bg-card dark:bg-muted`, 행이 틀보다 밝게 뜬다)이라 고칠 기준이 이미 있다. 신규 토큰은 필요 없다.

## 후보 1 (권장 1순위) AI 프롬프트 대화상자: 선택된 탭 칸이 검은 구멍처럼 보임
- 근거: `screenshots/prompt-dark-375.png`, `prompt-dark-1280.png`, 대조용 `prompt-light-375.png`. 성과 › 자산 성적표 › 'AI에게 전체 자산 진단 물어보기'에서 연다. 결산 AI 대화상자(settlement-view)도 같은 컴포넌트다.
- 실측(다크): 틀 `oklch .275` → 트랙 `bg-muted` `.31` → **선택 칸 `bg-background` `.16`**. 고도가 두 단계 아래로 떨어진다. 트랙과 칸의 대비는 약 1.5로, 인증카드(1.31)보다 크다. 선택 글자는 brand #5B6FBF이고 바탕 대비가 4.14라 본문 기준 4.5에 못 미친다.
- 위반 조항: §1.1 고도 순서, §4 세그먼트 '다크 활성 칸 = `dark:bg-foreground/15` + ring'(InlineSelector 규약). 이 화면만 자체 세그먼트를 쓰고 있어 공용 규약 밖에 있다.
- 원인: `src/app/(main)/_components/layout/ui/prompt-preview-dialog.tsx:86·94`
- 방향: 공용 `InlineSelector fullWidth`로 바꾸거나, 최소한 선택 칸에 `dark:bg-foreground/15` 같은 규약 클래스를 적용한다. 375에서 '리스크·부채 관리'가 2줄로 꺾이는 것도 같은 작업에서 정리한다. 범위는 1파일, 사용처는 3곳(성적표·결산·X-Ray)이다. X-Ray는 탭이 1개라 영향이 없다. risk:low.

## 후보 2 공유·동기화 / 앱 가이드 / 거래 삭제 대화상자: 선택 행이 틀보다 꺼져 보임
- 근거: `screenshots/sync-dark-375.png`, `sync-dark-1280.png`, `guide-dark-375.png`, 올바른 예 `fab-dark-375.png`, 라이트 `sync-light-375.png`
- 실측(다크): 틀 popover #24282F(L\*15.9) 안에 행 `bg-card` #191C22(L\*10.1)가 놓인다. 대비 1.15로 **아래 방향**이다. 같은 성격의 '선택 행'인 FAB 시트는 `dark:bg-muted`(.31)를 써서 위로 뜬다. 앱 안에서 같은 패턴이 정반대 고도를 갖는다. 닫기 버튼(`bg-secondary` .31)은 다시 위로 떠서, 한 대화상자 안에 '꺼진 행 + 떠 있는 버튼'이 섞여 있다.
- 강도: 인증카드(ΔL\* 12.2)의 절반쯤(ΔL\* 5.8)이다. 단독으로 보면 크게 튀지 않지만, 인증카드를 고친 뒤에는 이 화면들이 '같은 방식으로 꺼진 면'으로 남는다.
- 원인(같은 클래스): `header-menu/tool-menu.tsx:296·316·465·481` 등 대화상자 안 행 `bg-card`, `functions/cloud-sync/cloud-sync-menu-entry.tsx:244·263·290`, `forms/trade/guards/delete-rollback-dialog.tsx:81`. 단, tool-menu의 더보기 **페이지** 행(bg 위)은 정상이므로 대화상자 안 행만 대상으로 한다.
- 방향: FAB 시트 선례대로 `dark:bg-muted`를 덧붙인다(신규 토큰 0, 라이트 diff 0). §1.1 표에 '팝업 안 행·박스 = 다크 `bg-muted`' 1줄을 흡수한다. risk:low.

## 후보 3 스크린샷 가져오기 미리보기: 선택/해제 상태가 다크에서 뒤집힘
- 근거: 코드와 토큰 계산으로 판정했다. 스크린샷은 인식 API 응답이 있어야 해서 로컬에서는 재현하지 못했고, 후보로 선정되면 preview 데모로 찍는다.
- 계산(다크): 선택 행 `bg-card border` = .225(틀보다 어둡다). 해제 행 `bg-muted/30 opacity-60` ≈ .28(틀과 같거나 약간 밝다). **선택한 행이 더 꺼져 보이고 해제한 행이 더 떠 보인다.** 라이트는 선택=흰색이 위로 떠서 정상이다. 상태 판독이 모드에 따라 반대로 읽힌다.
- 원인: `forms/asset-update/screenshot/{cash,crypto,loan}-screenshot-import.tsx` `bg-card border-border`, `stock-screenshot-import.tsx:577`, `forms/trade/{,crypto-}trade-screenshot-import.tsx:460/371`. 같은 패턴이 6파일에 복제돼 있다.
- 방향: 선택 행을 `dark:bg-muted`로 바꾼다(후보 2와 같은 규칙). 6파일 복제는 공용 클래스 상수로 묶을지 developer가 판단한다. 첫 자산 등록 경로라 체감 빈도가 높다. risk:low.

## 해당 없음으로 확인한 곳
- 설정·더보기 페이지: bg 위 card라 정상 방향이다.
- 홈: 카드 .225 > bg .16으로 정상이다. 도넛 가운데는 투명(bg)이라 역전이 없다.
- InlineSelector 다크 활성 칸의 `ring-foreground/50`: 강하게 보이지만 3:1 확보를 위해 결정된 규약(§4, 5.148)이므로 후보에서 제외한다.
- 알려진 차이(5.184): Hero `지급` emerald와 표 brand의 차이는 사용자 신호가 있을 때만 다룬다. 이번에는 제외한다.

## 묶음 제안
후보 1~3은 원인이 같다(대화상자 안 면이 popover보다 낮다). '다크 팝업 내부 면 고도 정돈' 1건으로 묶어 같은 릴리스에서 처리할 수 있다. 공용 `--popover`나 dialog.tsx는 건드리지 않는다(영향 36곳, 5.185 ui-audit §6). qa 판정 기준: 다크에서 대화상자 안 행·선택 칸의 계산 배경 L이 틀(.275) 이상이고, 라이트 스크린샷은 변화 0이다.
