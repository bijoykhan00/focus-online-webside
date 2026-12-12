# Security notes: Focus Online website

This file explains what the website (frontend) already does, and what **must** be built on the
server (backend) before real bKash or Nagad payments are switched on.

The website is static (HTML, CSS, JS). It cannot keep secrets and it cannot be trusted with money.
Anything in the browser can be read and changed by the visitor. So all payment decisions happen on the server.

---

## 1. What the frontend already does

- Sends `POST /api/payment/bkash/init` or `POST /api/payment/nagad/init` with
  `Content-Type: application/json`, `credentials: 'same-origin'`, and an empty body `{}`.
  The browser does **not** send an amount or an invoice. The server decides them.
- Only one payment request at a time. Both buttons are locked and show "Connecting…" while it runs.
- Gives up after 15 seconds (AbortController) and shows a message.
- Expects this exact answer from the server:

  ```json
  { "redirectUrl": "https://..." }
  ```

  It only follows the link if it is `https` **and** the host is a bKash domain
  (`bka.sh`, `bkash.com`, or a subdomain) or a Nagad domain (`mynagad.com`, or a subdomain).
  Any other answer shows "We could not start the payment." This stops a fake server reply from
  sending customers to a phishing page. If bKash or Nagad give you a checkout URL on a different
  domain, add that domain in `js/main.js` (the `PAYMENT` object).
- **Never shows "payment successful".** Fields like `status: "success"` from the server are ignored.
  Success is only real after the server checks it with bKash/Nagad (see below).
- If there is no backend (GitHub Pages answers 404/405), it shows "Online payment will be available soon."
- No inline JavaScript, no inline styles, no `innerHTML`. Server data is only ever written with `textContent`.
- No app key, secret, username, password or merchant private key is in the frontend. Keep it that way.

### Complaint and contact forms (no backend needed)

- Both forms are checked in the browser (required fields, phone and email format, length limits).
  On a valid submit the page opens `https://wa.me/8801614306988?text=...` in a new tab with the
  form text filled in (`encodeURIComponent`). Nothing is sent by the website itself: the visitor
  presses Send in WhatsApp. The page never says "sent".
- Opening WhatsApp is a normal link navigation, so **no CSP change** was needed
  (`connect-src` and `form-action` stay `'self'`).
- Nothing is stored and nothing goes to a server, so there is no form data to protect on your side.
  If you later want complaints saved in a database or emailed automatically, that needs a backend
  (validate again on the server, rate limit, spam protection, never trust browser checks).
- Payment method details (merchant numbers, BRAC IDs) are plain public text with Copy buttons
  (Clipboard API). No QR codes.

### Coverage map (no backend, no network)

- The 3D map in #coverage is drawn by `js/main.js` from the local file `js/coverage-data.js`
  (same origin, loaded like `main.js`). The coordinates were looked up **once**, by hand, from
  OpenStreetMap Nominatim on 2026-12-12 and saved in that file. The live site makes no request
  to OpenStreetMap or any map service: no tiles, no API, no key, no library, no CDN.
- Built with DOM nodes, `textContent` and a canvas only. **No CSP change** was needed.
- OSM data is ODbL: the caption under the map credits "© OpenStreetMap contributors" with a link
  to https://www.openstreetmap.org/copyright. Keep that credit if the map stays.
- To add an area later: look it up once on https://nominatim.openstreetmap.org, check the result
  is really that place, and add it to `js/coverage-data.js`. Zone names there must match the list
  in `index.html` exactly.

---

## 2. What the backend MUST do (bKash and Nagad)

### Payment creation: server only
- Create the payment on the server, using the bKash Tokenized Checkout API / Nagad Merchant API.
- The **server** decides the amount, currency and invoice/order number (from your own database),
  never from anything the browser sends.
- Make each invoice number unique and save it before calling bKash/Nagad.
- Return only `{ "redirectUrl": "<checkout URL from bKash/Nagad>" }` to the browser.

### Payment verification + callback check
- After the customer pays, bKash/Nagad send them back to your **callback URL**. Do not trust the callback
  parameters alone.
- **bKash:** call *Execute Payment* and then *Query Payment* from the server. Mark the order paid only if the
  status is `Completed`, the `amount` and `merchantInvoiceNumber` match your saved order, and the `trxID`
  was not used before.
- **Nagad:** call the *Verify Payment* API from the server with the `payment_ref_id`. Check the
  signature/sensitive data with your Nagad keys, check `status: Success`, and that the amount and
  `orderId` match your saved order.
- Make it idempotent: processing the same callback twice must not mark two payments or deliver twice.
- Only then show a success page (rendered by the server, not by this frontend).

### CSRF protection
- Check the `Origin` (or `Referer`) header on every `POST /api/payment/*` request. Reject anything that is not
  your own domain.
- If you use login cookies, set them `Secure; HttpOnly; SameSite=Lax` (or `Strict`) and also use a CSRF token.

### Rate limiting
- Limit `/api/payment/*` per IP and per session (for example 10 requests per minute).
  This stops abuse of your bKash/Nagad API quota and fake order spam.

### /admin: protect it
- The public menu no longer links to `/admin`. Hiding a link is not security, so also:
  - strong passwords plus **2FA** (authenticator app) for every admin account
  - lock out or slow down after failed logins
  - `X-Robots-Tag: noindex` (or `<meta name="robots" content="noindex">`) on every admin page
  - if possible, allow admin only from known IPs or behind a VPN

### HTTPS only
- Serve everything over HTTPS. Redirect HTTP to HTTPS (the `.htaccess` does this on cPanel).
- The callback URLs you register with bKash/Nagad must be HTTPS.

### Secrets in environment variables
- bKash `app_key`, `app_secret`, `username`, `password` and the Nagad merchant private key / PG public key
  go in **environment variables** (or the host's secret manager), never in code and never in git.
- `.env` is already in `.gitignore`. Never commit it.
- Do not write secrets or full card/wallet data to logs.

### Sandbox first
- Test everything with the bKash and Nagad **sandbox** accounts before using live credentials.

---

## 3. Security headers: which file to keep

GitHub Pages **cannot send custom headers**. While the site is on GitHub Pages, the
`<meta http-equiv="Content-Security-Policy">` in `index.html` is the fallback. It cannot do
`frame-ancestors` (clickjacking protection), HSTS or the other headers: those only work as real HTTP headers.

When you choose real hosting, keep **one** of these and delete the other:

| Hosting | Keep | Delete |
|---|---|---|
| Netlify | `_headers` | `.htaccess` |
| Cloudflare Pages | `_headers` | `.htaccess` |
| cPanel / Apache | `.htaccess` | `_headers` |
| Vercel | neither: copy the same headers into a `vercel.json` `headers` block | both |
| Nginx | neither: copy the same headers into the server block with `add_header ... always;` | both |

Keep the meta CSP in `index.html` anyway; it does no harm next to the header.

If your payment API ends up on a **different domain** (for example `api.yourdomain.com`), add it to
`connect-src` in the CSP (in `index.html` and in the headers file), or the browser will block the request.

The headers set:
- `Content-Security-Policy`: `default-src 'self'`, no `'unsafe-inline'`, no `'unsafe-eval'`, `object-src 'none'`,
  `base-uri 'self'`, `frame-ancestors 'none'`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `Strict-Transport-Security: max-age=31536000; includeSubDomains` (add `preload` only when you are sure
  every subdomain will be HTTPS forever)

---

## 4. Before going live: checklist

- [x] Real address set in `index.html` (canonical, og:url, og:image, twitter:image): `https://bijoykhan00.github.io/focus-online-webside/`. Change it again if you move to a custom domain.
- [ ] Backend endpoints `/api/payment/bkash/init` and `/api/payment/nagad/init` built as in section 2
- [ ] Server-side verification for both providers tested in sandbox
- [ ] CSRF (Origin check), rate limiting, HTTPS, secrets in environment variables
- [ ] `/admin` behind strong auth + 2FA + noindex
- [ ] One headers file kept for your hosting (section 3)
