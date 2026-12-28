// 자체 Auth의 요청 제한이 쓰는 클라이언트 주소 — 프록시가 붙인 것만 믿는다.
//
// better-auth는 기본으로 X-Forwarded-For를 읽되 **주소가 둘 이상이면 건너뛴다**(누가 붙였는지 모르므로).
// 그러면 프록시를 두 번 지나는 운영 웹(Vercel rewrite → Tailscale Funnel)의 로그인이 전부 'IP 없음' 한 묶음으로
// 세어지고, 직접 호출하는 쪽도 헤더에 주소 하나만 더 써 넣으면 그 묶음에 들어간다 — 한 사람이 몇 초마다
// 로그인 요청을 보내는 것으로 모든 사용자의 로그인이 429가 됐다(2026-12-28 검토).
//
// 규칙은 레거시 프록시(`lib/legacy/nodeHandler.ts`의 proxiedAddress)와 같다: **마지막 항목**만 쓴다.
// 앞쪽은 클라이언트가 써 넣은 그대로 지나올 수 있고, 마지막은 바로 앞 프록시가 본 주소다.
// ⚠️ 운영 웹 경로에서는 그 주소가 Vercel의 것이라, 같은 출구를 지나는 웹 사용자끼리는 여전히 한 묶음이다.
//    사용자별로 가르려면 Vercel이 서명한 헤더가 필요하고 지금은 없다 — 앞쪽 항목을 믿으면 위조로 제한을 벗어난다.

/** better-auth가 읽을 단일 헤더. 클라이언트가 보낸 같은 이름의 값은 언제나 지운다. */
export const CLIENT_ADDRESS_HEADER = 'x-tc-client-ip';

/** X-Forwarded-For의 마지막 항목(바로 앞 프록시가 본 주소). 없으면 null. */
export function proxiedClientAddress(headers: Headers): string | null {
  const hops = (headers.get('x-forwarded-for') ?? '').split(',').map((h) => h.trim()).filter(Boolean);
  return hops.at(-1) ?? null;
}

/** 요청에 `CLIENT_ADDRESS_HEADER`를 서버가 정한 값으로 덮어쓴 사본을 돌려준다(본문·메서드는 그대로). */
export function withClientAddress(request: Request): Request {
  const headers = new Headers(request.headers);
  headers.delete(CLIENT_ADDRESS_HEADER);
  const address = proxiedClientAddress(request.headers);
  if (address) headers.set(CLIENT_ADDRESS_HEADER, address);
  return new Request(request, { headers });
}
