import { NextResponse, type NextRequest } from "next/server";
import { DASHBOARD_COOKIE, isAuthenticated } from "@/lib/dashboard-auth";

// 역주변 페이지 — 공개 주소는 /hospitals/역/[line]/[station], 라우트 폴더는 station/.
// 리터럴 한글 폴더(역/)는 배포본에서 매칭되지 않아 [sido]/[gu]/[dept]로 떨어지며 404가 났다
// (2026-12-05, sitemap 역 URL 7건). 그래서 여기서 ASCII 경로로 rewrite하고,
// 내부 경로를 직접 연 요청은 한글 주소로 301한다(중복 색인 방지).
const STATION_PUBLIC = "/hospitals/역/";
const STATION_INTERNAL = "/hospitals/station/";

function safeDecode(path: string): string {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/hospitals/")) {
    const decoded = safeDecode(pathname);
    if (decoded.startsWith(STATION_PUBLIC)) {
      const url = req.nextUrl.clone();
      url.pathname = STATION_INTERNAL + decoded.slice(STATION_PUBLIC.length);
      return NextResponse.rewrite(url);
    }
    if (decoded.startsWith(STATION_INTERNAL)) {
      const url = req.nextUrl.clone();
      url.pathname = STATION_PUBLIC + decoded.slice(STATION_INTERNAL.length);
      return NextResponse.redirect(url, 301);
    }
    return NextResponse.next();
  }

  // /dashboard 내부 페이지는 인증 필요 (단, /dashboard/login 제외)
  if (pathname.startsWith("/dashboard") && pathname !== "/dashboard/login") {
    const token = req.cookies.get(DASHBOARD_COOKIE)?.value;
    if (!isAuthenticated(token)) {
      const url = req.nextUrl.clone();
      url.pathname = "/dashboard/login";
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  // `/dashboard/:path*`만으로는 `/dashboard` 루트가 매칭되지 않음
  // 역주변 rewrite는 /hospitals/역/… 하나지만, 한글 세그먼트를 matcher에 직접 쓰면
  // 인코딩 형태에 따라 빗나갈 수 있어 /hospitals/:path*로 받고 안에서 거른다.
  matcher: ["/dashboard", "/dashboard/:path*", "/hospitals/:path*"],
};
