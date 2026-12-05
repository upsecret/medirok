/**
 * 시드 전용 Payload 부트스트랩 — 스키마 push를 끄고 데이터만 쓴다.
 *
 * 시드는 upsert(데이터 쓰기)만 필요한데 getPayload()는 dev 기본값으로 스키마
 * 자동 동기화(push)까지 수행한다. .env.local이 운영 DB를 가리키는 이 프로젝트에서는
 * 코드-DB 스키마 드리프트(예: P3 전 레거시 slug 컬럼)를 push가 DROP으로 메꾸려 들기
 * 때문에, 시드 경로에서는 항상 push를 차단한다.
 *
 * env 설정 후 dynamic import로 config를 로드해야 한다 — 정적 import는 호이스팅되어
 * payload.config.ts가 PAYLOAD_DB_PUSH를 읽은 뒤에 값이 설정되는 순서 역전이 생긴다.
 * (npm 스크립트 인라인 env 구문은 Windows cmd에서 동작하지 않아 여기서 설정한다.)
 */

import type { Payload } from "payload";

export async function getSeedPayload(): Promise<Payload> {
  process.env.PAYLOAD_DB_PUSH ??= "false";
  const { getPayload } = await import("payload");
  const { default: config } = await import("@payload-config");
  const payload = await getPayload({ config });
  return process.env.SEED_DRY === "1" ? dryPayload(payload) : payload;
}

/**
 * SEED_DRY=1 — 쓰지 않고 "지금 DB 값과 무엇이 달라지는지"만 출력한다(2026-12-05).
 *
 * 시드 파일은 몇 달 전 커밋 그대로인데 운영 DB는 그 사이 다른 스크립트로 바뀌었을 수 있다.
 * 문구 몇 줄을 고치려고 시드를 다시 돌리면 그 변경까지 되돌릴 수 있으므로, 먼저 이 모드로
 * 달라질 필드가 의도한 것뿐인지 본다. find/findByID는 그대로 읽고, update는 필드별 차이만
 * 찍고 기존 문서를 돌려주며, create·delete는 "할 일"만 찍는다.
 *   SEED_DRY=1 node --env-file=.env.local --import tsx/esm scripts/seed-dod.ts
 * (npm run seed:* 뒤에 붙는 revalidate는 쓰기 없이도 캐시를 비우므로 직접 호출한다.)
 */
function dryPayload(payload: Payload): Payload {
  const norm = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(norm);
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      // depth 0 관계는 id, 배열 행은 Payload가 붙인 id를 가진다 — 비교에서 뺀다
      if ("id" in o && Object.keys(o).length > 1 && "collection" in o === false && "relationTo" in o === false) {
        const { id: _id, ...rest } = o;
        void _id;
        return norm(rest);
      }
      // null·undefined 키는 "없음"과 같게 본다(Payload는 빈 필드를 null로 채워 돌려준다)
      return Object.fromEntries(
        Object.entries(o)
          .filter(([, x]) => x !== null && x !== undefined)
          .map(([k, x]) => [k, norm(x)]),
      );
    }
    // 날짜 필드: 시드는 "2026-07-12", DB는 "2026-07-12T00:00:00.000Z"로 돌려준다
    if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/.test(v)) return v.slice(0, 10);
    return v ?? null;
  };
  const short = (v: unknown) => {
    const s = JSON.stringify(v) ?? "undefined";
    return s.length > 160 ? `${s.slice(0, 160)}…(${s.length}자)` : s;
  };
  return new Proxy(payload, {
    get(target, prop, receiver) {
      if (prop === "update") {
        return async (args: { collection: string; id: string | number; data: Record<string, unknown> }) => {
          const cur = (await target.findByID({ collection: args.collection as never, id: args.id as never, depth: 0 })) as unknown as Record<string, unknown>;
          const changed = Object.keys(args.data).filter(
            (k) => JSON.stringify(norm(args.data[k])) !== JSON.stringify(norm(cur[k] as unknown)),
          );
          console.log(`    [dry] ${args.collection}#${args.id} 달라질 필드 ${changed.length}개${changed.length ? ": " + changed.join(", ") : ""}`);
          for (const k of changed) {
            console.log(`      - ${k}\n          지금: ${short(norm(cur[k]))}\n          시드: ${short(norm(args.data[k]))}`);
          }
          return cur;
        };
      }
      if (prop === "create") {
        return async (args: { collection: string; data: Record<string, unknown> }) => {
          console.log(`    [dry] ${args.collection} 새로 만들 문서: ${short(args.data.slug ?? args.data)}`);
          return { id: `dry-${String(args.data.slug ?? "new")}` };
        };
      }
      if (prop === "delete") {
        return async (args: { collection: string; id?: unknown; where?: unknown }) => {
          console.log(`    [dry] ${args.collection} 지울 문서: ${short(args.id ?? args.where)}`);
          return { docs: [] };
        };
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}
