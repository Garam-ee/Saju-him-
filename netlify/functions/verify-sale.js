/* 검로드 판매 ID 가 진짜인지 검로드에 물어본다.
 *
 * 왜 필요한가: 이 사이트에는 서버가 없어서 결제 확인을 브라우저에서만 했다.
 * 그 코드는 ?sale_id=1 만 붙여도 $19 리포트를 열어 줬고, 2026-12-11 부터는
 * 모양(영숫자 8자 이상)만 본다 — 모양은 누구나 흉내낼 수 있다. 진짜 확인은
 * 여기서 한다.
 *
 * 켜려면 넷리파이 Site settings → Environment variables:
 *   GUMROAD_ACCESS_TOKEN = 검로드 Settings → Advanced → Applications 에서 발급
 * 토큰이 없으면 200 + {ok:true, verified:false, reason:"no_token"} 을 돌려준다.
 * 함수가 없다고 돈 낸 사람이 잠기는 쪽으로 실패하면 안 되기 때문이다 —
 * 페이지는 그때 모양 검사까지만으로 열어 준다.
 *
 * GET /.netlify/functions/verify-sale?sale_id=XXXX
 *   {ok:true,  verified:true,  sale_id, product_id, refunded:false}
 *   {ok:false, verified:false, error:"not_found"|"other_product"|"refunded"}
 *   {ok:true,  verified:false, reason:"no_token"|"unreachable"}
 */
const PRODUCT_ID = "i5eJCTH3Z1RWgT5ypWi5Fw==";   // readhim
const SALE_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

const json = (code, body) => ({
  statusCode: code,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  body: JSON.stringify(body),
});

exports.handler = async (event) => {
  const q = event.queryStringParameters || {};
  const id = String(q.sale_id || q.purchase_id || "").trim();
  if (!SALE_ID_RE.test(id)) {
    return json(400, { ok: false, verified: false, error: "bad_id" });
  }

  const token = process.env.GUMROAD_ACCESS_TOKEN;
  if (!token) {
    console.log("verify-sale: GUMROAD_ACCESS_TOKEN not set — shape check only");
    return json(200, { ok: true, verified: false, reason: "no_token" });
  }

  try {
    const r = await fetch(
      "https://api.gumroad.com/v2/sales/" + encodeURIComponent(id) +
      "?access_token=" + encodeURIComponent(token));
    const d = await r.json().catch(() => null);
    if (!r.ok || !d || !d.success || !d.sale) {
      return json(200, { ok: false, verified: false, error: "not_found" });
    }
    const sale = d.sale;
    if (sale.product_id && sale.product_id !== PRODUCT_ID) {
      return json(200, { ok: false, verified: false, error: "other_product" });
    }
    if (sale.refunded) {
      return json(200, { ok: false, verified: false, error: "refunded",
                         sale_id: sale.id || id });
    }
    return json(200, { ok: true, verified: true,
                       sale_id: sale.id || id, product_id: sale.product_id || "",
                       refunded: false });
  } catch (e) {
    // 검로드가 죽었을 때 돈 낸 사람을 잠그지 않는다. 로그만 남긴다.
    console.log("verify-sale failed", e.message);
    return json(200, { ok: true, verified: false, reason: "unreachable" });
  }
};
