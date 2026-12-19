/**
 * 진성형외과 등록 시드 — 멱등(upsert) 스크립트 (2026-12-19 신규)
 *
 * 실행:
 *   npm run seed:drchin
 *   (= node --env-file=.env.local --import tsx/esm scripts/seed-drchin.ts)
 *   SEED_DRY=1 node --env-file=.env.local --import tsx/esm scripts/seed-drchin.ts   # 쓰지 않고 차이만
 *
 * - departments: 성형외과(plastic-surgery)를 맨 먼저 upsert — ensurePlasticSurgery()
 * - regions: 쓰지 않는다. 서울 › 강남구 › 역삼동이 운영 DB에 이미 있다(2026-12-19 조회: 역삼동 id 43, parent 강남구).
 *   없으면 관계가 비므로 아래 사전 확인에서 멈춘다.
 * - hospitals: 진성형외과 1곳을 slug 기준 upsert, 소속 전문의 1명(진세훈 대표원장) 포함
 * - 여러 번 실행해도 안전(존재하면 update, 없으면 create)
 *
 * 데이터 출처(2026-12-19 확인): drchin.co.kr 공식(운영 중) — 홈 JSON-LD(MedicalClinic: 주소·전화·요일별 진료시간·
 * foundingDate 1990-05), 병원 소개 /about/ (원장 소개·학력·경력, 오시는 길·진료시간, 푸터 지번).
 * 로컬 레포 ~/drchin-website(content/site.ts·content/pages/about.ts)는 참고용으로만 보고 값은 운영 페이지와 대조했다.
 *
 * 원칙 — 공식 사이트에서 확인되는 것만 쓴다.
 *   - 이름: 구글맵 장소명·사이트 로고·짧은 이름이 "진성형외과"라 그대로 쓴다(의료기관 정식 명칭은 "진성형외과의원" —
 *     JSON-LD name). slug는 이름에서 공백을 뺀 것.
 *   - 동(dong): 공식 사이트 푸터가 지번 "역삼동 820"을 함께 적는다 → 역삼동에 연결.
 *   - 가까운 역: 사이트 표기 "강남역 11번 출구에서 직진 50m". 노선 표기가 없어 2호선 출구 번호(1~12번)로 적고,
 *     도보 시간 표기가 없어 walkingMinutes는 비운다(상세 페이지가 생략한다).
 *     nearestStationName "강남역"은 stations.ts의 2호선·신분당선 역 이름과 같다 → /hospitals/역/2호선/강남역.
 *   - 후기·별점: 예온·디오디·힐하우스와 같은 방식 — 구글맵 공개 집계를 rating/reviewCount에, 발췌 3건을
 *     reviews[]에 출처 표기로 넣는다. 메디록 자체 검증(영수증/전화) 후기가 아니라 각 리뷰는
 *     isReceiptVerified/isPhoneVerified=false이고 stage2Reviews도 false다.
 *     **JSON-LD aggregateRating에는 넘기지 않는다** — 런북 §11-5.
 *   - 인증 단계: stage1(진료 이력 — 1990년 개원, 사이트 연혁·JSON-LD)과 stage3(성형외과 전문의)만 근거가 있다.
 *     stage4(시설·장비)는 근거 문서가 없어 false. 사이트의 자체 수치("37년간", "언론 보도 71건", 아카데미 차수)와
 *     미국 특허 번호(2026-12-01 문구 점검에서 번호 오기 의심으로 보류 중)는 쓰지 않는다.
 *   - drchin 한정 규칙: 0.001cc 자동화 기기/전용 기기를 교대 주입·자가진피재생술과 엮어 쓰지 않는다 — 이 시드는
 *     기기를 아예 언급하지 않는다. 제품 브랜드(쥬브젠)도 소개 문구·태그에 쓰지 않는다.
 *   - prices: 비급여 진료비를 메디록에 옮기지 않는다 — 빈 배열이면 상세 페이지가 "진료문의하기"를 낸다(추정가 금지).
 *   - tier=PREMIUM: 업시크릿 고객사(기존 7곳과 같음).
 */

import { ensurePlasticSurgery } from "./department-plastic-surgery";
import { getSeedPayload } from "./seed-payload";
import { upsertWithRefs } from "./upsert-with-refs";

/** 이 시드가 만들지 않고 운영에 이미 있다고 보는 지역 — 없으면 쓰기 전에 멈춘다 */
const REQUIRED_REGIONS = ["서울", "강남구", "역삼동"];

async function main() {
  const payload = await getSeedPayload();

  console.log("• 사전 확인 — 지역(regions)");
  for (const slug of REQUIRED_REGIONS) {
    const found = await payload.find({ collection: "regions", where: { slug: { equals: slug } }, limit: 1, depth: 0 });
    if (found.docs.length === 0) {
      throw new Error(`regions/${slug} 없음 — 지역 시드를 먼저 돌리거나 이 시드에 upsert를 추가할 것`);
    }
    console.log(`  = 있음  regions/${slug}`);
  }

  await ensurePlasticSurgery(payload);

  console.log("• 의원(hospitals) upsert — 진성형외과");
  await upsertWithRefs(payload, "hospitals", "진성형외과", {
    slug: "진성형외과",
    nameKr: "진성형외과",
    shortDescription: "강남역 11번 출구 인근 · 성형외과 전문의 직접 진료 · 함몰 흉터와 깊은 주름 치료",
    departmentSlug: "plastic-surgery",
    sidoSlug: "서울",
    regionSlug: "강남구",
    // 공식 사이트 푸터 "서울특별시 강남구 강남대로 412 규정빌딩 5층 (역삼동 820)" — 동 표기가 있어 역삼동에 연결
    dongSlug: "역삼동",
    addressLine: "서울특별시 강남구 강남대로 412 규정빌딩 5층 (역삼동 820)",
    // 사이트: "강남역 11번 출구에서 직진 50m, 도레미약국 건물 5층". 노선 표기 없음 → 2호선 출구 번호로 적는다.
    nearestStation: "2호선 강남역 11번 출구",
    nearestStationName: "강남역",
    // 도보 시간 표기가 없다("직진 50m"뿐) — walkingMinutes는 지어내지 않는다.
    tier: "PREMIUM",
    // JSON-LD telephone(+82-2-566-6131). 사이트 오시는 길은 "02-566-6131~2 / 02-566-6138"까지 적지만 대표 번호 하나만 쓴다.
    phone: "02-566-6131",
    // JSON-LD foundingDate "1990-05" · 사이트 "1990년 5월 강남역 개원"
    // 평점·후기 출처: 구글맵 "진성형외과"(성형외과 클리닉 · drchin.co.kr · 02-566-6131) 집계, 2026-12-19 확인.
    // 메디록 자체 검증(영수증/전화) 후기가 아니므로 각 리뷰는 isReceiptVerified/isPhoneVerified=false.
    // JSON-LD aggregateRating에는 넘기지 않는다 — 런북 §11-5.
    rating: 4.2,
    reviewCount: 64,
    doctorCount: 1,
    tags: ["흉터 치료", "주름 치료", "여드름 흉터", "팔자주름", "성형 흉터", "미간주름", "자가진피재생술"],
    certification: {
      stage1History: true,
      stage1Detail: "공식 사이트 연혁 기준 1990년 5월 강남역 개원 · 같은 자리에서 흉터·주름 진료",
      stage2Reviews: false,
      stage2Detail:
        "구글맵 공개 후기 64개 중 3건 발췌 게시(2026-12 확인) · 메디록 영수증·휴대폰 인증 후기는 수집 전",
      stage3Credentials: true,
      stage3Detail: "공식 사이트 원장 소개 기준 성형외과 전문의·의학박사 대표원장 1명 직접 진료",
      stage4Facility: false,
      stage4Detail: "",
      certifiedAt: "",
    },
    curationNote: {
      text: "강남역 11번 출구에서 직진 50m 거리에 있는 진성형외과입니다. 1990년 5월 이 자리에 개원해 깊은 주름과 함몰 흉터 치료를 중심으로 진료해 왔습니다. 성형외과 전문의인 진세훈 대표원장이 사전 예약제로 상담부터 시술까지 직접 진행하며, 여드름·수두·성형 수술 흉터와 팔자·미간·이마 주름 등을 부위별로 진료합니다.",
      curatorName: "메디록 큐레이션팀",
      curatorTitle: "",
    },
    // 의료진 — drchin.co.kr/about/ 원장 소개(2026-12-19). credentials는 "학력·경력" 항목 그대로,
    // specialty는 같은 페이지 기본 정보의 "진료 분야" 그대로. 한자 이름은 사이트에 없어 nameHanja를 비운다.
    // slug 로마자는 공식 영문 페이지(/en) 표기 "Jin Se-hun"을 따랐다(대기실 명판은 "Dr. CHIN SE HOON").
    doctors: [
      {
        slug: "jin-sehun",
        nameKr: "진세훈",
        title: "대표원장",
        specialty: "흉터·주름 치료",
        credentials: [
          "경희대학교 의과대학 졸업",
          "성형외과 전문의 취득",
          "의학박사",
          "경희의대 성형외과학교실 외래교수",
          "1988~1990년 강북삼성병원 성형외과 과장 역임",
          "1990년 진성형외과 개원",
        ],
      },
    ],
    // 비급여 진료비를 옮기지 않는다 — 빈 배열이면 상세 페이지에서 "진료문의하기" 노출(추정가 미조작).
    prices: [],
    // 구글맵 "진성형외과" 리뷰 발췌 (출처 표기, 메디록 미검증) — 2026-12-19 열람, 런북 §11-3 선별.
    // 본문은 원문 문장을 그대로 자르기만 했다(제외 문장: 다른 병원 비교·가격·효과 단정·제품명).
    // visitedAt은 구글 상대 날짜를 확인일 기준 월로 환산(±1개월, "2년 전"은 오차가 더 크다).
    reviews: [
      {
        id: "google-seo-hyunsu",
        rating: 5,
        content:
          "어머니께서 미간 주름이 너무 심해져서 고민하다가 방문했어요. 원장님께서 딱 보시고 거짓 없이 솔직하게 말씀해주셔서 믿음이 갔네요. 불필요한 말도 일절 없었구요. 잘 봐주셔서 감사하네요.",
        reviewerName: "서현수 (Google)",
        visitedAt: "2026-02",
        isReceiptVerified: false,
        isPhoneVerified: false,
      },
      {
        id: "google-j2d1129",
        rating: 5,
        content:
          "경력이 오래 되셔서 그런지 믿음이 가네요. 직원분들도 잘 응대해주셔서 대기하는 동안 불편함 없이 잘 다녀왔네요.",
        reviewerName: "j2d1129 (Google)",
        visitedAt: "2026-02",
        isReceiptVerified: false,
        isPhoneVerified: false,
      },
      {
        id: "google-min",
        rating: 5,
        content:
          "저는 여드름흉터가 양볼에 심하게 있어서 방문했구요. 상담할 땐 원장님께서 좀 무뚝뚝하시고 그래서 사실 걱정도 쪼금 됐지만 시술 하실 땐 안 아프니까 걱정 말라는 등 편한 마음으로 시술 받을 수 있게 대해주셔서 좋았어요.",
        reviewerName: "min (Google)",
        visitedAt: "2024-12",
        isReceiptVerified: false,
        isPhoneVerified: false,
      },
    ],
    hours: {
      // JSON-LD openingHoursSpecification: 월~금 10:00–18:30, 토 10:00–15:00. 점심은 오시는 길 표기(PM 12:00~01:00).
      weekday: "평일 10:00–18:30",
      saturday: "10:00–15:00",
      lunch: "12:00–13:00",
      // 일요일·공휴일·국경일 휴무 → 미기입
    },
  });

  console.log("\n✅ 진성형외과 등록 완료");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ 시드 실패:", err);
  process.exit(1);
});
