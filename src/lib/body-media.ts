// 본문 이미지 조회 — 마크다운의 `media:<파일 이름>` 참조를 media 문서로 푼다 (2026-12-22).
//
// 조회 방식: 글 한 편이 참조하는 파일 이름을 모아 **filename IN (…) 쿼리 한 번**으로 읽는다.
// 참조가 없는 글(기준일 이전 글 전부)은 쿼리를 하지 않는다 — 기존 글의 렌더·비용은 그대로다.
// hospitals-data의 rawMediaDocs(전량 조회, limit 500)를 재사용하지 않은 이유: 본문 이미지는
// 글마다 2~3장씩 쌓여 media 수가 그 한도를 넘는 날이 오는데, 그때 조용히 그림이 빠진다.
//
// 캐시: 다른 데이터 모듈과 같다 — React cache로 요청 안 중복 조회를 없애고, 페이지 캐시는
// ISR(revalidate 3600) + 시드 뒤 /revalidate(revalidatePath "/" layout)가 비운다.
// 이 프로젝트는 캐시 태그를 쓰지 않는다.

import { cache } from "react";
import { getPayloadClient } from "@/lib/payload";
import { mapBodyImageDoc, type Raw } from "@/lib/payload-mappers";
import { bodyMediaFilenames } from "@/lib/body-media-refs";
import { absMediaUrl } from "@/lib/site";
import type { BodyImage } from "@/types";

export type BodyMediaMap = ReadonlyMap<string, BodyImage>;

const EMPTY: BodyMediaMap = new Map();

// React cache는 인자 동일성으로 묶으므로 배열 대신 줄바꿈으로 이은 문자열을 키로 쓴다.
const findByFilenames = cache(async (key: string): Promise<Map<string, BodyImage>> => {
  const names = key.split("\n");
  const payload = await getPayloadClient();
  const res = await payload.find({
    collection: "media",
    where: { filename: { in: names } },
    limit: names.length,
    depth: 0,
    pagination: false,
  });
  const map = new Map<string, BodyImage>();
  for (const d of res.docs as unknown as Raw[]) {
    const img = mapBodyImageDoc(d);
    if (img) map.set(String(d.filename), img);
  }
  return map;
});

/**
 * 본문이 참조하는 media → 파일 이름별 BodyImage.
 * 풀리지 않는 참조(문서가 없거나 크기를 모름)는 맵에 없고, 서버 로그로 경고한다 —
 * 화면에서는 그 그림만 빠진다(Markdown이 그리지 않는다).
 *
 * @param context 로그에 남길 위치 (예: "blog/yeon-incheon-dental")
 */
export async function getBodyMedia(markdown: string, context: string): Promise<BodyMediaMap> {
  const names = bodyMediaFilenames(markdown);
  if (names.length === 0) return EMPTY;
  const map = await findByFilenames(names.join("\n"));
  const missing = names.filter((n) => !map.has(n));
  if (missing.length > 0) {
    console.warn(
      `[본문 이미지] ${context}: media 문서를 찾지 못해 그리지 않습니다 — ${missing.join(", ")}`,
    );
  }
  return map;
}

/** JSON-LD image에 덧붙일 본문 이미지 절대 URL — 본문에 나온 순서, 풀린 것만 */
export function bodyImageUrls(markdown: string, media: BodyMediaMap): string[] {
  return bodyMediaFilenames(markdown).flatMap((n) => {
    const img = media.get(n);
    return img ? [absMediaUrl(img.url)] : [];
  });
}
