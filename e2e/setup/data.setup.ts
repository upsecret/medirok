// 테스트 데이터 픽스처 준비 — Payload REST API로 시드 데이터를 확인하고
// 스펙들이 공유할 slug/경로 샘플을 e2e/.state.json에 기록한다.
// slug→FK 전환(M5) 이후: 병원 문서는 관계(id)만 가지므로
// regions/departments/doctors를 함께 조회해 지역·진료과 샘플을 파생한다.
import { test as setup, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { E2EState } from "../helpers";
import { blogOwnerSlug } from "../../src/lib/blog-groups";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STATE_PATH = path.join(HERE, "..", ".state.json");

type Doc = Record<string, unknown>;

const relId = (v: unknown): number | string | undefined => {
  if (v == null) return undefined;
  if (typeof v === "number" || typeof v === "string") return v;
  if (typeof v === "object") return (v as Doc).id as number | string;
  return undefined;
};

setup("시드 데이터 확인 및 픽스처 기록", async ({ request }) => {
  // 블로그 40편(2026-12-19)부터 dev 서버에서 전 편 GET이 30초 기본 제한을 넘는다(편당 0.6~1.9초 컴파일).
  setup.setTimeout(180_000);
  const state: E2EState = {
    hospitalCount: 0,
    hospitalSlug: null,
    hospitalWithoutReviewsSlug: null,
    magazineCount: 0,
    magazineSlug: null,
    magazine: null,
    region: null,
    blog: null,
    thumbnail: {
      magazineSlug: null,
      magazineWithoutSlug: null,
      blogHospitalSlug: null,
      blogPostSlug: null,
    },
    crossLinks: {
      authorMagazineSlug: null,
      authorDoctorName: null,
      authorHospitalSlug: null,
      linkedHospitalsMagazineSlug: null,
      hospitalWithAuthoredMagsSlug: null,
    },
  };

  // ── 참조 데이터 (관계 id 해석용) ──
  const [hRes, rRes, dRes, docRes] = await Promise.all([
    request.get("/api/hospitals?limit=20&depth=0"),
    request.get("/api/regions?limit=500&depth=0"),
    request.get("/api/departments?limit=100&depth=0"),
    request.get("/api/doctors?limit=200&depth=0"),
  ]);
  expect(hRes.status(), "Payload REST /api/hospitals 응답 확인").toBe(200);
  expect(rRes.status(), "Payload REST /api/regions 응답 확인").toBe(200);
  expect(dRes.status(), "Payload REST /api/departments 응답 확인").toBe(200);
  expect(docRes.status(), "Payload REST /api/doctors 응답 확인").toBe(200);

  const hBody = (await hRes.json()) as { docs?: Doc[]; totalDocs?: number };
  const regions = ((await rRes.json()) as { docs?: Doc[] }).docs ?? [];
  const departments = ((await dRes.json()) as { docs?: Doc[] }).docs ?? [];
  const doctors = ((await docRes.json()) as { docs?: Doc[] }).docs ?? [];

  const regionById = new Map(regions.map((r) => [r.id as number | string, r]));
  const deptById = new Map(departments.map((d) => [d.id as number | string, d]));
  const hospitalIdsWithDoctors = new Set(
    doctors.map((d) => relId(d.hospital)).filter((v) => v != null)
  );

  state.hospitalCount = hBody.totalDocs ?? hBody.docs?.length ?? 0;
  const docs = hBody.docs ?? [];

  // 상세 페이지 테스트(의료진·후기·인증 박스)가 유의미하도록 데이터가 풍부한 병원 우선
  const firstHospital =
    docs.find(
      (d) =>
        hospitalIdsWithDoctors.has(relId(d.id) ?? (d.id as number | string)) &&
        Array.isArray(d.reviews) &&
        (d.reviews as unknown[]).length > 0 &&
        d.certification &&
        relId(d.region) != null
    ) ?? docs[0];

  // 후기가 비어 있는 병원 — 제로 상태 렌더와 aggregateRating 미주입을 검증한다.
  // 집계까지 0인 쪽을 먼저 찾고(그쪽이 ★ 0 가드까지 덮는다), 없으면 후기만 빈 문서를 쓴다.
  const emptyReviews = docs.filter(
    (d) => Array.isArray(d.reviews) && (d.reviews as unknown[]).length === 0
  );
  const hospitalWithoutReviews =
    emptyReviews.find((d) => Number(d.rating) === 0) ?? emptyReviews[0];
  state.hospitalWithoutReviewsSlug = hospitalWithoutReviews
    ? String(hospitalWithoutReviews.slug ?? "") || null
    : null;

  if (firstHospital) {
    state.hospitalSlug = String(firstHospital.slug ?? "") || null;

    // 지역 SEO 경로 샘플: region 관계 → 부모 체인으로 동/구/시도 파생
    const chain: Doc[] = [];
    let cur = regionById.get(relId(firstHospital.region) ?? "");
    let guard = 0;
    while (cur && guard++ < 4) {
      chain.unshift(cur);
      const pid = relId(cur.parent);
      cur = pid != null ? regionById.get(pid) : undefined;
    }
    const byLevel = (lvl: string) => chain.find((r) => r.level === lvl);
    const sidoDoc = byLevel("sido");
    const guDoc = byLevel("sigungu");
    const deptDoc = deptById.get(relId(firstHospital.department) ?? "");

    if (sidoDoc && guDoc && deptDoc) {
      state.region = {
        sido: String(sidoDoc.slug),
        gu: String(guDoc.slug),
        dept: String(deptDoc.nameKr),
        sidoName: String(sidoDoc.nameKr ?? sidoDoc.slug),
        guName: String(guDoc.nameKr ?? guDoc.slug),
      };
    }
  }

  // ── 매거진 ──
  const mRes = await request.get("/api/magazines?limit=100&depth=0&sort=-publishedAt");
  expect(mRes.status(), "Payload REST /api/magazines 응답 확인").toBe(200);
  const mBody = (await mRes.json()) as { docs?: Doc[]; totalDocs?: number };
  state.magazineCount = mBody.totalDocs ?? mBody.docs?.length ?? 0;
  const magazineDocs = mBody.docs ?? [];

  // 200을 반환하는 첫 매거진 slug 탐색 (미공개 글 등 방어)
  for (const doc of magazineDocs) {
    const slug = String(doc.slug ?? "");
    if (!slug) continue;
    const res = await request.get(`/magazine/${encodeURIComponent(slug)}`);
    if (res.status() === 200) {
      state.magazineSlug = slug;
      state.magazine = {
        hasShortAnswer: Boolean(String(doc.shortAnswer ?? "").trim()),
        hasFaq: Array.isArray(doc.faqBlocks) && doc.faqBlocks.length > 0,
        category: String(doc.category ?? "") || null,
        type: String(doc.type ?? "") || null,
      };
      break;
    }
  }

  // 관계는 depth=0에서 id(단수) / id 배열(hasMany)로 온다.
  const doctorById = new Map(doctors.map((d) => [relId(d.id) ?? (d.id as number | string), d]));
  const hospitalById = new Map(docs.map((h) => [relId(h.id) ?? (h.id as number | string), h]));

  // ── 병원 블로그 ──
  // URL 1단계는 "소유자" — 병원 slug, 또는 네트워크 병원이면 블로그 그룹 slug(src/lib/blog-groups.ts).
  // hospital 관계가 해석되는 글만 픽스처로 쓴다.
  const bRes = await request.get("/api/blog-posts?limit=100&depth=0&sort=-publishedAt");
  expect(bRes.status(), "Payload REST /api/blog-posts 응답 확인").toBe(200);
  const bBody = (await bRes.json()) as { docs?: Doc[]; totalDocs?: number };
  const blogDocs = bBody.docs ?? [];
  const blogCount = bBody.totalDocs ?? blogDocs.length;

  const blogPaths: string[] = [];
  for (const doc of blogDocs) {
    const slug = String(doc.slug ?? "");
    const hospital = hospitalById.get(relId(doc.hospital) ?? "");
    const branchSlug = hospital ? String(hospital.slug ?? "") : "";
    if (!slug || !branchSlug) continue;
    const hospitalSlug = blogOwnerSlug(branchSlug);
    const path = `/blog/${encodeURIComponent(hospitalSlug)}/${encodeURIComponent(slug)}`;
    const res = await request.get(path);
    if (res.status() !== 200) continue;
    blogPaths.push(path);
    // 대표 픽스처는 FAQ와 저자 의사를 모두 갖춘 글이 검증 범위가 넓다.
    // 경로 목록은 계속 모아야 하므로 여기서 break하지 않는다.
    const better = !state.blog || !(state.blog.hasFaq && state.blog.hasAuthorDoctor);
    if (better) {
      state.blog = {
        count: blogCount,
        hospitalSlug,
        postSlug: slug,
        hasFaq: Array.isArray(doc.faqBlocks) && doc.faqBlocks.length > 0,
        sourceCount: Array.isArray(doc.sourcePosts) ? doc.sourcePosts.length : 0,
        hasAuthorDoctor: relId(doc.authorDoctor) != null,
        allPaths: [],
      };
    }
  }
  if (state.blog) state.blog.allPaths = blogPaths;

  // ── 대표 이미지 픽스처 ──
  const withThumb = magazineDocs.find((m) => relId(m.thumbnail) != null);
  const withoutThumb = magazineDocs.find((m) => relId(m.thumbnail) == null);
  state.thumbnail.magazineSlug = withThumb ? String(withThumb.slug ?? "") || null : null;
  state.thumbnail.magazineWithoutSlug = withoutThumb
    ? String(withoutThumb.slug ?? "") || null
    : null;

  for (const doc of blogDocs) {
    if (relId(doc.thumbnail) == null) continue;
    const hospital = hospitalById.get(relId(doc.hospital) ?? "");
    const hSlug = hospital ? String(hospital.slug ?? "") : "";
    if (!hSlug) continue;
    state.thumbnail.blogHospitalSlug = blogOwnerSlug(hSlug);
    state.thumbnail.blogPostSlug = String(doc.slug ?? "") || null;
    break;
  }

  // ── 관계 교차링크 픽스처 (slug→FK 전환으로 생긴 cross-link) ──

  // (1) authorDoctor가 실제 의사로 해석되는 매거진 + 그 의사의 소속 의원
  for (const m of magazineDocs) {
    const docId = relId(m.authorDoctor);
    const doctor = docId != null ? doctorById.get(docId) : undefined;
    if (!doctor) continue;
    const hospital = hospitalById.get(relId(doctor.hospital) ?? "");
    state.crossLinks.authorMagazineSlug = String(m.slug ?? "") || null;
    state.crossLinks.authorDoctorName = String(doctor.nameKr ?? "") || null;
    state.crossLinks.authorHospitalSlug = hospital ? String(hospital.slug ?? "") || null : null;
    if (state.crossLinks.authorHospitalSlug) break; // 병원 링크까지 가능한 것을 우선
  }

  // (2) linkedHospitals(hasMany)가 1건 이상인 매거진
  const linkedMag = magazineDocs.find(
    (m) => Array.isArray(m.linkedHospitals) && (m.linkedHospitals as unknown[]).length > 0
  );
  if (linkedMag) state.crossLinks.linkedHospitalsMagazineSlug = String(linkedMag.slug ?? "") || null;

  // (3) 소속 의사가 매거진을 1편 이상 쓴 의원
  const authoredDoctorIds = new Set(
    magazineDocs.map((m) => relId(m.authorDoctor)).filter((v) => v != null)
  );
  const authoredHospitalIds = new Set(
    doctors
      .filter((d) => authoredDoctorIds.has(relId(d.id) ?? (d.id as number | string)))
      .map((d) => relId(d.hospital))
      .filter((v) => v != null)
  );
  const hospitalWithMags = docs.find((h) =>
    authoredHospitalIds.has(relId(h.id) ?? (h.id as number | string))
  );
  if (hospitalWithMags) {
    state.crossLinks.hospitalWithAuthoredMagsSlug = String(hospitalWithMags.slug ?? "") || null;
  }

  if (state.hospitalCount === 0) {
    console.warn(
      "⚠️  Payload DB에 병원 데이터가 없습니다. 관련 테스트는 skip됩니다. (시드: npm run e2e:seed)"
    );
  }
  if (state.magazineCount === 0) {
    console.warn("⚠️  Payload DB에 매거진 데이터가 없습니다. 관련 테스트는 skip됩니다.");
  }
  if (!state.blog) {
    console.warn(
      "⚠️  Payload DB에 병원 블로그 데이터가 없습니다. 관련 테스트는 skip됩니다. (시드: npm run seed:blog-posts)"
    );
  }

  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
});
