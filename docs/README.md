# Ace Varsity — Project Structure

```
/
├── index.html              Homepage (stays at root)
├── 404.html                Error page (stays at root — most static hosts expect this)
├── _redirects              Netlify 301s from old root-level URLs to their current /pages/ locations
│
├── components/             Shared HTML fragments, fetched + injected via JS on every page
│   ├── navbar.html
│   └── footer.html
│
├── css/
│   ├── main-style.css        Global design tokens, resets, shared layout (loaded on every page)
│   ├── components/           Styles for the shared navbar/footer fragments
│   │   ├── navbar.css
│   │   └── footer.css
│   └── pages/                 Page-specific styles, mirroring /pages/<category>/
│       ├── root/                404.css, index.css
│       ├── company/             about.css, contact.css
│       ├── content/             newspaper.css
│       ├── tools/                academic-calendar.css, jamb-past-questions.css,
│       │                        jamb-syllabus.css, jamb-syllabus-view.css,
│       │                        self-improvement-books.css
│       ├── legal/                accessibility.css, disclaimer.css, policy.css, terms.css
│       └── support/              help.css, report.css
│
├── js/
│   ├── core/                  Backend/auth logic, loaded wherever a page needs auth state
│   │   ├── supabase-config.js   Initializes the Supabase client (load this first)
│   │   ├── auth.js               Login/signup/reset/session helpers
│   │   └── auth-guard.js         Route protection + logout for authenticated pages
│   └── components/            Scripts for the shared navbar/footer fragments
│       ├── navbar.js             Search, mobile menu, theme toggle, app-mode, auth-state UI
│       └── footer.js             Newsletter form, back-to-top, social links
│
├── images/                  Site images + /favicon
├── assets/                  Course PDFs (Courses/) and JAMB materials (jamb-materials/,
│                            including 14 detailed subject syllabus pages)
│
├── cbt/                     Computer-based test pages (JAMB, GST, mock, practice)
│
├── pages/
│   ├── auth/                 Login, signup, dashboard, profile, password reset, OAuth callback
│   ├── admin/                 (stub — not yet built)
│   ├── marketplace/           (stub — not yet built)
│   ├── company/               About, Contact, Contribute, Partners, Social, Course Request
│   ├── content/                Blog, Blog view, Newspaper
│   ├── tools/                 GPA Calculator, Resources, Academic Calendar,
│   │                         JAMB materials/past questions/syllabus, PDF viewer,
│   │                         Self-improvement books
│   ├── legal/                  Privacy Policy, Copyright Policy, Disclaimer, Terms, Accessibility
│   └── support/                Help/FAQ, Report an issue
│
├── docs/                    schema.sql, this README — not served to visitors
└── _archive/                Orphaned/unused files kept for reference, not linked
    from the live site (Demo.html, untitled.html, back-to-top.html, main.js)
```

## Path conventions

- Pages at site root (`index.html`, `404.html`) reference assets as `css/main-style.css`,
  `css/pages/root/404.css`, `js/core/auth.js`, etc.
- Pages one level deep (`pages/auth/*.html`, `cbt/*.html`) prefix one `../`:
  `../css/main-style.css`, `../js/core/auth.js`.
- Pages two levels deep (`pages/company/*.html`, `pages/tools/*.html`, etc.) prefix `../../`:
  `../../css/pages/company/about.css`, `../../js/core/auth.js`.
- Cross-page navigation links (navbar dropdowns, footer columns, in-page CTAs)
  use full `https://acevarsity.com.ng/...` URLs.

## Adding a new page

1. Put the `.html` file in the right `/pages/<category>/` folder (or create a new
   category if it's genuinely a new kind of page).
2. Put its stylesheet in the matching `css/pages/<category>/` folder, and its
   own script (if any) inline or as a new file — there's no page-specific `/js/pages/`
   folder yet since every page's own logic currently lives inline; add one if that changes.
3. Load, in order: `main-style.css` → page-specific CSS → (if needed) `core/supabase-config.js`
   → `core/auth.js` → the navbar/footer fetch-and-inject script (see any sibling page for
   the exact snippet).
4. Link to the new page from `components/navbar.html` and/or `components/footer.html`
   using the full `https://acevarsity.com.ng/...` form.
5. If you ever rename or move a page again, add an entry to `/_redirects`.

## Adding a new shared component

Shared components (like navbar/footer) live in three places that all need to move
together if renamed: the fragment in `components/`, its stylesheet in `css/components/`,
and its script in `js/components/`.
