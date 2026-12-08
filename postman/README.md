# Postman collection — IndianCoffeeMart API

Complete REST surface of `indiancoffeemart-backend`: **204 requests** covering all **203 endpoints** plus the `/test` health check.

Generated on 7 Dec 2026 by parsing `index.js` and every mounted file in `Route/`.

## Files

| File | What it is |
|---|---|
| `IndianCoffeeMart.postman_collection.json` | The collection. Import this. |
| `IndianCoffeeMart-production.postman_environment.json` | `baseUrl` = `https://api.indiancoffeemart.com` |
| `IndianCoffeeMart-local.postman_environment.json` | `baseUrl` = `http://localhost:8000` |
| `generate-collection.js` | Regenerates all of the above from the current source |

## Importing

1. Postman → **Import** → drop in the collection file and both environment files.
2. Pick an environment from the top-right selector.
3. Requests are grouped into 30 folders, one per `Route/` file, labelled with the prefix it is mounted at — e.g. `Bid   (/api/bids)`.

Every request's **description** names the exact source, e.g. `Controller/Bid.js → exports.createBid`, so you can jump from a request to the code that serves it.

## Authentication — there is none

The backend issues no token and has no auth middleware, so **every request in this collection works without credentials**.

Login endpoints return the full user record; the clients then pass `userId` as a plain path or body parameter. That is the current state of the system, not a shortcut taken by this collection. See `HANDOVER.md` §5.3 in the repository root.

Collection variables `farmerId`, `traderId`, `productId` and `bidId` are provided so you can paste real ids once and reuse them across requests.

## Example responses

**All 204 requests carry saved example responses — 602 in total.** Open a request and use the example dropdown (top right of the response pane) to see them without sending anything.

| Status | Examples |
|---|---|
| 200 OK | 183 |
| 201 Created | 21 |
| 400 Bad Request | 104 |
| 401 / 403 | 10 |
| 404 Not Found | 99 |
| 409 Conflict | 2 |
| 500 / 502 | 183 |

These were read out of the controllers' own `res.status(...).json(...)` calls, so **the status codes and the error messages are the real ones** — the text in a 404 example is the text the API actually returns.

Where a handler returns a Mongoose result rather than an object literal, the example is built from that model's schema: correct field names, correct types, correct enum and default values. Values that come from a variable at runtime appear as `<name>` placeholders.

`GET /api/aadhaar/callback` returns HTML, not JSON; its example reflects that.

## What the request bodies are, and are not

| | |
|---|---|
| 97 | `GET` requests — no body |
| 93 | writes with a JSON body |
| &nbsp;&nbsp;↳ 75 | have fields filled in |
| &nbsp;&nbsp;↳ 18 | legitimately take no body — they act on a path parameter only |
| 14 | `multipart/form-data` (multer uploads) |

**Field names are accurate. Field values are placeholders.**

Bodies were derived from each controller's `req.body` destructuring. Five endpoints pass `req.body` straight into Mongoose, so their fields come from the model's top-level schema keys instead — those requests say so in their description.

**Required vs optional is not encoded.** Check the controller named in the description before relying on a body.

For `multipart/form-data` requests the file field name is a best guess except where the description states it was confirmed. Verify against the route before use.

## Things worth knowing before you test

- **`/api/payments/apple/*` is dead.** Apple IAP was removed; Razorpay is the only live payment path on both platforms. Those four requests are included for completeness only.
- **`POST /api/upload-video` is a two-step flow.** Upload the video first with the form field `productvideofile`, take the `url` from the response, then submit the product form with that URL.
- **The two `*-upload-signature` endpoints** return a signed Cloudinary token so clients can upload direct to Cloudinary and bypass nginx.
- **Writes hit real data.** There is no staging backend — `BASE_URL` is hardcoded in 53 client source files, so production is the only deployed environment. Use the local environment for anything destructive.

## Regenerating after a code change

```bash
cd indiancoffeemart-backend/postman
node generate-collection.js
```

It reads `../index.js`, `../Route/*.js`, `../Controller/*.js` and `../Modal/*.js`, and rewrites the collection and both environment files in place. No dependencies beyond Node.

## Related

- `../DATABASE.md` — every collection, field, enum, index and relationship in the database
- `../tools/extract-schemas.js` and `../tools/generate-database-md.js` — regenerate that document

The parser handles the quirks of this codebase: commented-out `// exports.fn` blocks that shadow live definitions, both export styles (`exports.fn =` and `const fn = … module.exports = {}`), routes written without a trailing semicolon, and `req.body?.field` optional chaining. If you change the shape of a route or controller and a request comes out with an empty body, that is where to look.

Three routes in `Route/Product.js` are written inline rather than in a controller and cannot be parsed; they are filled in from the `INLINE` map near the top of the generator.
