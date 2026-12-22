import { notFound, permanentRedirect } from "next/navigation";
import Link from "next/link";
import type { Route } from "next";
import { getAllBlogPosts, getBlogPost, getBlogPostsByOwner } from "@/lib/blog-data";
import { blogGroupBySlug, blogGroupOfHospital, blogOwnerSlug } from "@/lib/blog-groups";
import { getHospitalBySlug, getDoctorBySlug, decodeParam } from "@/lib/hospitals-data";
import { ShortAnswerBlock } from "@/components/ShortAnswerBlock";
import { FaqBlock } from "@/components/FaqBlock";
import { HospitalCard } from "@/components/HospitalCard";
import { BlogPostCard } from "@/components/BlogPostCard";
import { BlogSourceAttribution } from "@/components/BlogSourceAttribution";
import { Markdown } from "@/components/Markdown";
import { MedicalDisclaimer } from "@/components/MedicalDisclaimer";
import { AuthorProfile } from "@/components/AuthorProfile";
import { Thumbnail } from "@/components/Thumbnail";
import { JsonLd } from "@/components/JsonLd";
import {
  blogPostingSchema,
  faqPageSchema,
  breadcrumbSchema,
} from "@/lib/schema-generator";
import { SITE_URL, absMediaUrl } from "@/lib/site";
import { blogSourceLabel } from "@/lib/blog-source";
import { getBodyMedia, bodyImageUrls } from "@/lib/body-media";

// 시드는 즉시 라이브라 캐시를 안 쓰고 있었다. 이제 ISR로 두고 발행 직후 반영은
// /revalidate 엔드포인트가 담당한다(scripts/revalidate.ts · 런북 §9-3).
export const revalidate = 3600;

// URL 1단계는 "소유자" — 병원 slug 또는 블로그 그룹 slug(src/lib/blog-groups.ts).
// 글의 사실 귀속(관련 의원 카드·작성 주체·출처 박스)은 늘 실제 지점(post.hospitalSlug)을 쓴다.
interface PageProps {
  params: Promise<{ hospitalSlug: string; slug: string }>;
}

export async function generateStaticParams() {
  const posts = await getAllBlogPosts();
  return posts
    .filter((p) => p.hospitalSlug)
    .map((p) => ({ hospitalSlug: blogOwnerSlug(p.hospitalSlug), slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps) {
  const raw = await params;
  const ownerSlug = decodeParam(raw.hospitalSlug);
  const post = await getBlogPost(ownerSlug, decodeParam(raw.slug));
  if (!post) return {};
  const canonical = `/blog/${ownerSlug}/${post.slug}`;
  const images = post.thumbnail
    ? [absMediaUrl(post.thumbnail.featureUrl)]
    : undefined;
  return {
    title: post.seoTitle,
    description: post.metaDescription,
    alternates: { canonical },
    openGraph: {
      title: post.seoTitle,
      description: post.metaDescription,
      type: "article",
      url: canonical,
      images,
    },
    ...(images && {
      twitter: {
        card: "summary_large_image" as const,
        title: post.seoTitle,
        description: post.metaDescription,
        images,
      },
    }),
  };
}


/** 글 머리 출처 표기 — 원출처가 네이버 블로그와 웹사이트에 걸치면 둘 다 적는다(2026-12-19 강남셀리팅의원). */
function sourceChannels(sourceBlogUrl: string, sourcePosts: { url: string }[]): string {
  const primary = blogSourceLabel(sourceBlogUrl);
  const other = sourcePosts.map((p) => blogSourceLabel(p.url)).find((k) => k.kind !== primary.kind);
  return other ? `${primary.channel}·${other.channel}` : primary.channel;
}

export default async function BlogPostDetailPage({ params }: PageProps) {
  const raw = await params;
  const ownerSlug = decodeParam(raw.hospitalSlug);
  const postSlug = decodeParam(raw.slug);

  // 그룹에 묶인 지점 slug로 들어오면 그룹 URL로 영구 이동 — 지점별로 발행됐던 옛 URL 대응
  const branchGroup = blogGroupOfHospital(ownerSlug);
  if (branchGroup) {
    permanentRedirect(
      `/blog/${encodeURIComponent(branchGroup.slug)}/${encodeURIComponent(postSlug)}`
    );
  }

  // (소유자, slug) 쌍으로 조회 — slug만 맞는 URL이 200이면 같은 글이 중복 색인된다
  const post = await getBlogPost(ownerSlug, postSlug);
  if (!post) notFound();

  const authorDoctor = post.authorDoctorSlug
    ? await getDoctorBySlug(post.authorDoctorSlug)
    : undefined;

  const [hospital, siblings, bodyMedia] = await Promise.all([
    getHospitalBySlug(post.hospitalSlug),
    getBlogPostsByOwner(ownerSlug),
    // 본문 `media:` 이미지 — 참조가 없으면 쿼리하지 않는다
    getBodyMedia(post.body, `blog/${post.slug}`),
  ]);
  if (!hospital) notFound();

  // 그룹이면 병원 소식 단위 이름(예: 힐하우스피부과), 아니면 병원 이름
  const ownerName = blogGroupBySlug(ownerSlug)?.nameKr ?? hospital.nameKr;
  const otherPosts = siblings.filter((p) => p.slug !== post.slug);
  const ownerUrl = `${SITE_URL}/blog/${encodeURIComponent(ownerSlug)}`;
  const url = `${ownerUrl}/${post.slug}`;

  // 저자 = 원문 작성 주체. 원장 명의 글이면 Person, 병원 명의 글이면 병원(Organization).
  // post.authorName(재구성 담당)은 바이라인 표기용이며 저자로 선언하지 않는다 —
  // 재구성 주체는 publisher(메디록)와 출처 박스가 이미 밝힌다.
  const authorName = authorDoctor?.nameKr ?? hospital.nameKr;
  const authorTitle = authorDoctor?.title;

  const schemas: Record<string, unknown>[] = [
    breadcrumbSchema([
      { name: "홈", url: SITE_URL },
      { name: "병원 소식", url: `${SITE_URL}/blog` },
      { name: ownerName, url: ownerUrl },
      { name: post.seoTitle, url },
    ]),
    blogPostingSchema({
      title: post.seoTitle,
      description: post.metaDescription,
      publishedAt: post.publishedAt,
      url,
      authorName,
      authorTitle,
      authorIsPerson: Boolean(authorDoctor),
      authorUrl: authorDoctor
        ? undefined
        : `${SITE_URL}/hospital/${encodeURIComponent(hospital.slug)}`,
      sourcePosts: post.sourcePosts,
      sourceBlogUrl: post.sourceBlogUrl,
      imageUrl: post.thumbnail
        ? absMediaUrl(post.thumbnail.featureUrl)
        : undefined,
      bodyImageUrls: bodyImageUrls(post.body, bodyMedia),
    }),
  ];

  if (post.faqBlocks && post.faqBlocks.length > 0) {
    schemas.push(faqPageSchema(post.faqBlocks));
  }

  return (
    <>
      <JsonLd data={schemas} />

      <nav className="bg-white border-b border-[var(--color-surface-border)] py-2.5">
        <div className="container-content text-sm text-[var(--color-text-muted)]">
          <Link href="/">홈</Link> › <Link href={"/blog" as Route}>병원 소식</Link> ›{" "}
          <Link href={`/blog/${ownerSlug}` as Route}>{ownerName}</Link>
        </div>
      </nav>

      <article className="bg-white">
        <header className="container-content pb-6 pt-10 md:pt-14">
          <div className="mb-4 flex items-center gap-3">
            <span className="rounded-full bg-[var(--color-accent-100)] px-3 py-1 text-xs font-semibold text-[var(--color-accent-700)]">
              병원 소식
            </span>
            <span className="text-xs text-[var(--color-text-muted)]">
              {post.publishedAt}
            </span>
          </div>
          <h1 className="editorial !text-[38px] md:!text-[54px]">{post.seoTitle}</h1>
          <p className="mt-5 text-base text-[var(--color-text-muted)]">
            {hospital.nameKr}
            {authorDoctor && (
              <>
                {" · "}
                <span className="text-[var(--color-text-primary)] font-medium">
                  {authorDoctor.nameKr}
                </span>
                {authorDoctor.title && ` ${authorDoctor.title}`}
              </>
            )}
          </p>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">
            의원 공식 {sourceChannels(post.sourceBlogUrl, post.sourcePosts)} 기반 재구성 · 원문 {post.sourcePosts.length}편
          </p>
        </header>

        {post.thumbnail && (
          <div className="container-content pb-8">
            <Thumbnail thumbnail={post.thumbnail} variant="feature" priority />
          </div>
        )}

        <div className="container-content pb-8">
          <ShortAnswerBlock
            answer={post.shortAnswer}
            authorName={authorName}
            authorTitle={authorTitle}
          />

          <Markdown source={post.body} media={bodyMedia} />

          {post.faqBlocks && post.faqBlocks.length > 0 && (
            <FaqBlock faqs={post.faqBlocks} />
          )}

          <BlogSourceAttribution
            hospitalName={hospital.nameKr}
            sourceBlogName={post.sourceBlogName}
            sourceBlogUrl={post.sourceBlogUrl}
            sourcePosts={post.sourcePosts}
          />

          {authorDoctor && (
            <AuthorProfile
              authorDoctor={authorDoctor}
              authorHospital={hospital}
              authorName={post.authorName}
              authorTitle={post.authorTitle}
            />
          )}

          <section className="my-8 pt-6 border-t border-[var(--color-surface-border)]">
            <h2 className="text-lg font-medium mb-3">관련 메디록 의원</h2>
            <HospitalCard hospital={hospital} />
          </section>

          <MedicalDisclaimer type={post.disclaimerType} />
        </div>
      </article>

      {otherPosts.length > 0 && (
        <section className="bg-[var(--color-surface-bg)] py-7 border-t border-[var(--color-surface-border)]">
          <div className="container-content">
            <h2 className="text-lg font-medium mb-3">
              {ownerName}의 다른 글
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {otherPosts.slice(0, 3).map((p) => (
                <BlogPostCard
                  key={p.slug}
                  post={p}
                  hospitalSlug={ownerSlug}
                />
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
