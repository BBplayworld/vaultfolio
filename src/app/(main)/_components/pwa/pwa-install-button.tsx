"use client";

import { Download } from "lucide-react";
import { HEADER_ENTRY_BTN_GHOST, HEADER_ICON_BTN } from "../header-menu/menu-styles";
import { track } from "@/lib/analytics/ga";
import { PwaInstallFlow } from "./pwa-install-flow";

/** 헤더의 다운로드 아이콘 설치 버튼. 설치 흐름은 PwaInstallFlow(웰컴가이드와 공용)에 위임. */
export function PwaInstallButton() {
  return (
    <PwaInstallFlow>
      {({ onClick }) => (
        <button
          onClick={() => {
            track("feature_use", { category: "install_icon_tap" });
            onClick();
          }}
          // 359px 이하에서는 숨겨 헤더 한 줄(상세|성과|투자)이 겹치지 않게 한다(#263 R-2). 설치 안내는 설정 > 알림·웰컴에 있다
          className={`${HEADER_ICON_BTN} ${HEADER_ENTRY_BTN_GHOST} max-[358px]:hidden`}
          aria-label="앱 설치"
          title="앱 설치"
        >
          <Download className="size-6" />
        </button>
      )}
    </PwaInstallFlow>
  );
}
