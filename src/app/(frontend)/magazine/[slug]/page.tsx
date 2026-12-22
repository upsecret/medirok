import { notFound } from "next/navigation";
import Link from "next/link";
import {
  getAllMagazines,
  getMagazineBySlug,
  getAuthorOtherArticles,
  getRelatedMagazines,
} from "@/lib/magazines-data";
import {
  getDoctorBySlug,
  getHospitalByDoctorSlug,
  getHospitalsBySlugs,
} from "@/lib/hospitals-data";
import { ShortAnswerBlock } from "@/components/ShortAnswerBlock";
import { FaqBlock } from "@/components/FaqBlock";
import { PriceTable } from "@/components/PriceTable";
import { HospitalCard } from "@/components/HospitalCard";
import { MagazineCard } from "@/components/MagazineCard";
import { Markdown } from "@/components/Markdown";
import { MedicalDisclaimer } from "@/components/MedicalDisclaimer";
import { AuthorProfile } from "@/components/AuthorProfile";
import { Thumbnail } from "@/components/Thumbnail";
import { JsonLd } from "@/components/JsonLd";
import {
  articleSchema,
  faqPageSchema,
  qnaPageSchema,
  breadcrumbSchema,
} from "@/lib/schema-generator";
import { SITE_URL, absMediaUrl } from "@/lib/site";
import { getBodyMedia, bodyImageUrls } from "@/lib/body-media";

// 시드는 즉시 라이브라 캐시를 안 쓰고 있었다. 이제 ISR로 두고 발행 직후 반영은
// /revalidate 엔드포인트가 담당한다(scripts/revalidate.ts · 런북 §9-3).
export const revalidate = 3600;

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  const list = await getAllMagazines();
  return list.map((m) => ({ slug: m.slug }));
}

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  const m = await getMagazineBySlug(slug);
  if (!m) return {};
  const canonical = `/magazine/${m.slug}`;
  // 공유 미리보기는 상대 경로를 해석하지 못하는 크롤러가 있어 절대 URL로 넘긴다
  const images = m.thumbnail ? [absMediaUrl(m.thumbnail.featureUrl)] : undefined;
  return {
    title: m.seoTitle,
    description: m.metaDescription,
    alternates: { canonical },
    openGraph: {
      title: m.seoTitle,
      description: m.metaDescription,
      type: "article",
      url: canonical,
      images,
    },
    ...(images && {
      twitter: {
        card: "summary_large_image" as const,
        title: m.seoTitle,
        description: m.metaDescription,
        images,
      },
    }),
  };
}

export default async function MagazineDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const magazine = await getMagazineBySlug(slug);
  if (!magazine) notFound();

  const authorDoctor = magazine.authorDoctorSlug
    ? await getDoctorBySlug(magazine.authorDoctorSlug)
    : undefined;

  const [linkedHospitals, relatedMagazines, authorHospital, authorOtherArticles, bodyMedia] =
    await Promise.all([
      getHospitalsBySlugs(magazine.linkedHospitalSlugs ?? []),
      getRelatedMagazines(magazine),
      authorDoctor ? getHospitalByDoctorSlug(authorDoctor.slug) : undefined,
      // 저자 의사가 쓴 다른 글 (AuthorProfile에 전달)
      authorDoctor ? getAuthorOtherArticles(authorDoctor.slug, magazine.slug) : [],
      // 본문 `media:` 이미지 — 참조가 없으면 쿼리하지 않는다
      getBodyMedia(magazine.body, `magazine/${magazine.slug}`),
    ]);

  const url = `${SITE_URL}/magazine/${magazine.slug}`;

  // Schema 자동 생성
  const schemas: Record<string, unknown>[] = [
    breadcrumbSchema([
      { name: "홈", url: SITE_URL },
      { name: "매거진", url: `${SITE_URL}/magazine` },
      { name: magazine.seoTitle, url },
    ]),
  ];

  if (magazine.type === "qna") {
    schemas.push(
      qnaPageSchema({
        question: magazine.seoTitle,
        answer: magazine.shortAnswer,
        authorName: magazine.authorName,
        publishedAt: magazine.publishedAt,
      })
    );
  } else {
    schemas.push(
      articleSchema({
        type: "Article",
        title: magazine.seoTitle,
        description: magazine.metaDescription,
        publishedAt: magazine.publishedAt,
        authorName: magazine.authorName,
        authorTitle: magazine.authorTitle,
        url,
        imageUrl: magazine.thumbnail
          ? absMediaUrl(magazine.thumbnail.featureUrl)
          : undefined,
        bodyImageUrls: bodyImageUrls(magazine.body, bodyMedia),
      })
    );
  }

  if (magazine.faqBlocks && magazine.faqBlocks.length > 0) {
    schemas.push(faqPageSchema(magazine.faqBlocks));
  }

  return (
    <>
      <JsonLd data={schemas} />

      <nav className="bg-white border-b border-[var(--color-surface-border)] py-2.5">
        <div className="container-content text-sm text-[var(--color-text-muted)]">
          <Link href="/">홈</Link> › <Link href="/magazine">매거진</Link> ›{" "}
          {magazine.category}
        </div>
      </nav>

      <article className="bg-white">
        <header className="container-content pb-6 pt-10 md:pt-14">
          <div className="mb-4 flex items-center gap-3">
            <span className="rounded-full bg-[var(--color-accent-100)] px-3 py-1 text-xs font-semibold text-[var(--color-accent-700)]">
              {magazine.category}
            </span>
            <span className="text-xs text-[var(--color-text-muted)]">
              {magazine.publishedAt}
            </span>
          </div>
          <h1 className="editorial !text-[38px] md:!text-[54px]">{magazine.seoTitle}</h1>
          {magazine.authorName && (
            <p className="mt-5 text-base text-[var(--color-text-muted)]">
              메디록{" "}
              {authorDoctor ? (
                <>
                  <span className="text-[var(--color-text-primary)] font-medium">
                    {authorDoctor.nameKr}
                  </span>
                  {" · "}
                  {authorDoctor.title}
                </>
              ) : (
                <>
                  {magazine.authorName}
                  {magazine.authorTitle && ` · ${magazine.authorTitle}`}
                </>
              )}
            </p>
          )}
        </header>

        {/* 히어로는 이미지가 있을 때만 — 목록 카드와 달리 높이를 맞출 형제가 없어
            플레이스홀더를 띄울 이유가 없다 */}
        {magazine.thumbnail && (
          <div className="container-content pb-8">
            <Thumbnail
              thumbnail={magazine.thumbnail}
              variant="feature"
              priority
            />
          </div>
        )}

        <div className="container-content pb-8">
          <ShortAnswerBlock
            answer={magazine.shortAnswer}
            authorName={magazine.authorName}
            authorTitle={magazine.authorTitle}
          />

          <Markdown source={magazine.body} media={bodyMedia} />

          {magazine.priceTable && magazine.priceTable.length > 0 && (
            <PriceTable rows={magazine.priceTable} />
          )}

          {magazine.faqBlocks && magazine.faqBlocks.length > 0 && (
            <FaqBlock faqs={magazine.faqBlocks} />
          )}

          <AuthorProfile
            authorDoctor={authorDoctor}
            authorHospital={authorHospital}
            authorName={magazine.authorName}
            authorTitle={magazine.authorTitle}
            otherArticles={authorOtherArticles}
          />

          {linkedHospitals.length > 0 && (
            <section className="my-8 pt-6 border-t border-[var(--color-surface-border)]">
              <h2 className="text-lg font-medium mb-3">
                관련 메디록 의원
              </h2>
              <div className="space-y-2">
                {linkedHospitals.map((h) => (
                  <HospitalCard key={h.slug} hospital={h} />
                ))}
              </div>
            </section>
          )}

          <MedicalDisclaimer type={magazine.disclaimerType} />
        </div>
      </article>

      {relatedMagazines.length > 0 && (
        <section className="section-space border-t border-[var(--color-surface-border)] bg-[var(--color-surface-bg)]">
          <div className="container-page">
            <h2 className="editorial mb-6">관련 매거진</h2>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              {relatedMagazines.map((m) => (
                <MagazineCard key={m.slug} magazine={m} />
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
