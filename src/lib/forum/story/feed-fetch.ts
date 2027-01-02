// 제목 소스 전용 호출(서버) — 내장 fetch는 연결 제한이 10초로 고정돼 node:https를 쓴다. 연결 제한은 호출 제한(signal)과 같고, IPv4 먼저 시도한다.
// 리다이렉트는 따라가지 않는다(3xx 상태 그대로 돌려준다). 허용 호스트·https 검사는 호출 쪽 guardedGet이 한다.
import { lookup } from "node:dns";
import { request as httpsRequest, type RequestOptions } from "node:https";
import type { LookupFunction } from "node:net";
import { MAX_BYTES, type FetchFn } from "./trend";

const ipv4First = ((host, options, done) => lookup(host, { ...options, order: "ipv4first" }, done as never)) as LookupFunction;
/** 주소 하나에 2초 안에 붙지 않으면 다음 주소(IPv4 → IPv6)도 시도한다 */
export const CONNECT_OPTIONS = { autoSelectFamily: true, autoSelectFamilyAttemptTimeout: 2000, lookup: ipv4First } satisfies RequestOptions & { autoSelectFamily: boolean; autoSelectFamilyAttemptTimeout: number };

export const makeFeedFetch = (request: typeof httpsRequest = httpsRequest): FetchFn => (url, init) => new Promise((resolve, reject) => {
  const req = request(url, { ...CONNECT_OPTIONS, method: "GET", headers: { "user-agent": "SecretAsset", ...init.headers }, signal: init.signal }, (res) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const done = () => resolve({ ok: (res.statusCode ?? 0) >= 200 && (res.statusCode ?? 0) < 300, status: res.statusCode, text: async () => Buffer.concat(chunks).toString("utf8") });
    res.on("data", (c: Buffer) => {
      chunks.push(c); size += c.length;
      if (size >= MAX_BYTES) { done(); res.destroy(); } // 256KB에서 자른다
    });
    res.on("end", done);
    res.on("error", reject);
  });
  req.on("error", reject);
  req.end();
});
