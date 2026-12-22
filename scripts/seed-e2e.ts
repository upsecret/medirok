/**
 * e2e 전용 시드 — 로컬 Postgres(docker-compose.e2e.yml)에 결정적 픽스처 주입
 *
 * 실행:
 *   npm run e2e:seed
 *   (= node --env-file=.env.e2e --import tsx/esm scripts/seed-e2e.ts)
 *
 * - scripts/legacy-seed-data.ts(진료과·지역·병원) + legacy-seed-magazines.ts(매거진)를
 *   slug 기준 upsert — 여러 번 실행해도 안전
 * - 쓰기는 upsertWithRefs(M4)가 slug 표기를 관계(FK)로 변환해 수행
 * - 안전장치: DATABASE_URL이 로컬(localhost/127.0.0.1)이 아니면 즉시 중단
 *   (프로덕션 DB 오염 방지 — e2e는 절대 프로덕션에 시드하지 않는다)
 * - 본문 이미지 픽스처 글 1편(2026-12-22) — e2e/fixtures/body-image-post.ts. 운영 글 본문은
 *   본문 이미지를 쓰는 글이 아직 없으므로, `media:` 렌더·JSON-LD·실패 경로를 이 글로 검사한다.
 */

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { getPayload } from "payload";
import config from "@payload-config";
import { seedDepartments, seedRegions, seedHospitals } from "./legacy-seed-data";
import { seedMagazines } from "./legacy-seed-magazines";
import { upsertWithRefs } from "./upsert-with-refs";
import { ensureBodyImage } from "./body-images";
import { BODY_IMAGE_FIXTURE } from "../e2e/fixtures/body-image-post";

type AnyData = Record<string, unknown>;

function assertLocalDatabase(): void {
  const url = process.env.DATABASE_URL ?? "";
  const isLocal = /localhost|127\.0\.0\.1/.test(url);
  if (!isLocal) {
    console.error(
      "✗ 중단: DATABASE_URL이 로컬 DB가 아닙니다. e2e 시드는 로컬 Postgres에만 허용됩니다.\n" +
        "  npm run e2e:db:up 후 .env.e2e 환경으로 실행하세요."
    );
    process.exit(1);
  }
}

async function main() {
  assertLocalDatabase();
  const payload = await getPayload({ config });

  // 레거시 시드는 영문 지역 slug(seoul, gangnam…)를 쓰지만 운영 URL 체계는
  // 한국어 slug(서울, 강남구…)다 (scripts/migrate-korean-urls.ts 참고).
  // 운영과 동일한 체계로 변환해 주입한다: region.slug = nameKr, parentSlug = 상위 nameKr.
  const regionByEngSlug = new Map(seedRegions.map((r) => [r.slug, r]));
  const toKr = (engSlug?: string): string | undefined =>
    engSlug ? (regionByEngSlug.get(engSlug)?.nameKr ?? engSlug) : undefined;

  console.log(`• 진료과(departments) upsert — ${seedDepartments.length}건`);
  for (const d of seedDepartments) {
    await upsertWithRefs(payload, "departments", d.slug, d as unknown as AnyData);
  }

  console.log(`• 지역(regions) upsert — ${seedRegions.length}건 (한국어 slug로 변환)`);
  for (const r of seedRegions) {
    const data = { ...r, slug: r.nameKr, parentSlug: toKr(r.parentSlug) ?? "" };
    await upsertWithRefs(payload, "regions", data.slug, data as unknown as AnyData);
  }

  console.log(`• 병원(hospitals) upsert — ${seedHospitals.length}건 (지역 참조 한국어화)`);
  for (const h of seedHospitals) {
    const data = {
      ...h,
      regionSlug: toKr(h.regionSlug) ?? h.regionSlug,
      dongSlug: toKr(h.dongSlug),
    };
    await upsertWithRefs(payload, "hospitals", h.slug, data as unknown as AnyData);
  }

  console.log(`• 매거진(magazines) upsert — ${seedMagazines.length}건 (지역 참조 한국어화)`);
  for (const m of seedMagazines) {
    const data = { ...m, linkedRegionSlug: toKr(m.linkedRegionSlug) };
    await upsertWithRefs(payload, "magazines", m.slug, data as unknown as AnyData);
  }

  // ── 본문 이미지 픽스처 글 (e2e 전용) ──
  // 운영 시드와 같은 업로드 함수(ensureBodyImage)로 올리고, 같은 검사(upsertWithRefs)를 거친다.
  // e2e는 로컬 디스크(media/)에 저장한다. 문서는 있는데 파일이 지워졌으면(운영 반영 전
  // `rm -rf media/` — 런북 §10-3) 같은 이름으로 다시 올려 픽스처가 스스로 낫게 한다.
  const fx = BODY_IMAGE_FIXTURE;
  console.log(`• 본문 이미지 픽스처 — blog-posts/${fx.post.slug} (그림 ${fx.rendered.length}장 + 올리지 않는 참조 ${fx.missing.length})`);
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "medirok-e2e-body-"));
  const fileGone = async (name: string): Promise<boolean> =>
    fs.access(path.resolve("media", name)).then(() => false, () => true);
  const thumb = await ensureBodyImage(payload, fx.thumbnail, tmp, {
    refresh: await fileGone(fx.thumbnail.filename),
  });
  console.log(`  ${thumb.created ? "+ 생성" : "= 재사용"}  media ${fx.thumbnail.filename} (대표 이미지)`);
  for (const img of fx.rendered) {
    const r = await ensureBodyImage(payload, img, tmp, { refresh: await fileGone(img.filename) });
    console.log(`  ${r.created ? "+ 생성" : "= 재사용"}  media ${img.filename}`);
  }
  await fs.rm(tmp, { recursive: true, force: true });
  await upsertWithRefs(
    payload,
    "blog-posts",
    fx.post.slug,
    { ...fx.post, thumbnail: thumb.id },
    { bodyImages: fx.images }
  );

  console.log("✓ e2e 시드 완료");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
