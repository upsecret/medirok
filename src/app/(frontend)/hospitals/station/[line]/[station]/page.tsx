import { notFound } from "next/navigation";
import Link from "next/link";
import { HospitalCard } from "@/components/HospitalCard";
import { getAllHospitals, decodeParam } from "@/lib/hospitals-data";
import { findStation, stationUrl } from "@/lib/stations";

// 공개 주소는 /hospitals/역/[line]/[station]이다. 이 폴더(station/)는 내부 경로다.
//
// 예전에는 폴더 이름이 리터럴 한글(역/)이었는데, 배포본에서 그 정적 세그먼트가
// 매칭되지 않아 요청이 [sido]/[gu]/[dept]로 떨어지고 404가 났다(sitemap 역 URL 7건,
// 2026-12-05 운영 확인). 그래서 폴더는 ASCII로 두고 src/middleware.ts가
// /hospitals/역/… 요청을 이 경로로 rewrite한다. /hospitals/station/…을 직접 열면
// 한글 주소로 301 — 같은 페이지가 두 주소로 색인되지 않게 한다.
//
// generateStaticParams는 붙이지 않는다(예전 InvalidCharacterError 이력). ISR로 둔다.
export const revalidate = 1800;

interface PageProps {
  params: Promise<{ line: string; station: string }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { line, station } = await params;
  const found = findStation(decodeParam(line), decodeParam(station));
  if (!found) return {};
  return {
    title: `${found.station.name} 인근 메디록 인증 병원 | ${found.line.lineName}`,
    description: `${found.line.lineName} ${found.station.name} 주변 메디록 4단계 인증 병원. 평점·가격·후기를 비교하세요.`,
    alternates: { canonical: stationUrl(found.line.lineSlug, found.station.slug) },
  };
}

export default async function StationHospitalsPage({ params }: PageProps) {
  const { line, station } = await params;
  const found = findStation(decodeParam(line), decodeParam(station));
  if (!found) notFound();

  const { line: subwayLine, station: subwayStation } = found;
  const hospitals = (await getAllHospitals()).filter(
    (h) => h.nearestStationName === subwayStation.name
  );

  return (
    <>
      <nav className="bg-white border-b border-[var(--color-surface-border)] py-2.5">
        <div className="container-page text-sm text-[var(--color-text-muted)]">
          홈 › <Link href="/hospitals">병원찾기</Link> › 역주변 ›{" "}
          {subwayLine.lineName} › {subwayStation.name}
        </div>
      </nav>

      <section className="bg-[var(--color-primary-800)] py-12 text-white md:py-16">
        <div className="container-page">
          <span className="eyebrow !text-[var(--color-accent-300)]">
            {subwayLine.lineName} · 역주변
          </span>
          <h1 className="editorial mt-3 !text-white">{subwayStation.name} 인근 병원</h1>
          <p className="mt-3 text-base leading-relaxed text-[var(--color-primary-200)]">
            {subwayLine.lineName} {subwayStation.name} 주변의 메디록 4단계 인증
            병원입니다.
          </p>
        </div>
      </section>

      <section className="section-space border-t border-[var(--color-surface-border)] bg-white">
        <div className="container-page max-w-5xl">
          <div className="flex justify-between items-baseline mb-4">
            <h2>
              메디록 인증 병원 ({hospitals.length})
            </h2>
          </div>
          {hospitals.length > 0 ? (
            <div className="space-y-5">
              {hospitals.map((h) => (
                <HospitalCard key={h.slug} hospital={h} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-[var(--color-text-muted)] text-center py-10">
              {subwayStation.name} 인근에 등록된 메디록 인증 병원이 아직 없습니다.
            </p>
          )}
        </div>
      </section>
    </>
  );
}
