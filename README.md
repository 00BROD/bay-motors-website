# Bay Motors website (bay-motors.com)

This is a complete copy of the Bay Motors website, saved file for file from the live
site on December 28, 2026. It is yours to keep, host and change.

## What is in here

- Every page: home, services, each repair page, towing, reviews, about, contact, book,
  privacy, terms, the Halloween page, the Yelp page, the Shop Floor staff page and the
  "page not found" page
- All photos, videos, fonts, styles and scripts under `assets/`
- `robots.txt`, `sitemap.xml`, `llms.txt`
- `vercel.json`: the same security and caching settings the live site sends

Every page is a plain `index.html` file inside a folder named after its address.
For example the brake page at `/brake-repair-hayward/` is the file
`brake-repair-hayward/index.html`. The look of the whole site is in `assets/site.css`.

## How to download it

Click the green **Code** button at the top of this page, then **Download ZIP**.

## How to put it on your own Vercel account

1. Sign in at vercel.com with your own account.
2. Add New, then Project, then Import Git Repository, and pick this repository.
3. Leave every setting as it is and click Deploy. There is nothing to build.

This copy was test-deployed to Vercel with no settings changed on December 28, 2026:
the pages, the redirects, the "page not found" page and the security settings all
matched the live site.

After that, any change saved to this repository goes live on its own.

## What is NOT in here (read this before switching the domain over)

Three parts of the site run on the server, and server code cannot be copied from a
live website. They are still running in the original Vercel project:

| Address | Used by |
|---|---|
| `/api/request-call` | The "request a call" form |
| `/api/event` | The site's activity counting |
| `/api/mechanic-outcomes/` | The Shop Floor staff page, to save what staff enter |

On a copy hosted from this repository:

- Every page, photo and video works.
- The "request a call" form cannot send. The customer sees: "Could not send right
  now. Please call or text (510) 565-0947 and the shop will take care of you."
  (Tested on this copy on December 28, 2026.)
- The Shop Floor staff page opens but cannot save.

So keep bay-motors.com pointed at the original project until those three pieces are
moved or rebuilt. Once the original Vercel account is recovered, the server code is
inside that project and can be downloaded from there.
