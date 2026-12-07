# Manoyuti blog publishing workspace — approved design

Prepared 7 December 2026. Approved by the user: “okay go ahead”. Implementation branch: `codex/blog-publishing`.

## Outcome

The practice administrator creates an editor account. The editor signs in, completes two-factor authentication, writes and previews an article, then selects Publish. The article appears in the public journal without a code change or Vercel redeployment. Editing a published article creates a private draft; readers continue to see the last published version until the editor publishes the update. Unpublishing removes the article from public pages, sitemap and feed.

The homepage design, psychology care palette, client confidentiality and previously prepared scheduling work are preserved. This feature will be developed on a separate branch based on the current tested confidentiality work. It needs its own tested SQL migration. Production activation of the underlying confidentiality migration and secrets is still pending.

## Approaches considered

| Approach                                                            | Trade-off                                                                                                                                         |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| In-app editor backed by the existing Supabase project — recommended | Reuses staff authentication and allows explicit separation from clinical data. Requires building and maintaining the editing/publishing workflow. |
| External headless CMS                                               | Supplies a mature editor but adds another administration surface, integration and data-access model.                                              |
| Repository-backed posts                                             | Fits the current static implementation but introduces a build/redeployment step into publishing.                                                  |

## Accounts and authorization

- Administrators create/deactivate editor accounts under People, using a login email and initial password. Passwords go only to Supabase Auth and are never returned or stored in editor/profile tables.
- A separate editor membership table controls publishing access. No public self-signup or user-editable role assignment.
- Editors receive a dedicated dashboard with Articles, Author profile and Account. They can create, preview, publish, update and unpublish their own articles. Administrators can oversee all articles and editor accounts.
- Editors must not gain access to bookings, clients, private messages, psychologist calendars, clinical notes or files. Existing clinical access helpers must explicitly continue to exclude editor-only identities; adding a role must not fall through an existing psychologist-versus-admin conditional.
- Author name, professional role, bio, public profile URL and photo are public editorial metadata. Login email stays private. Credentials and review claims are never fabricated or labelled verified automatically.
- Staff two-factor authentication, short sessions, origin checks, rate limits and current account-state checks apply to publishing mutations and media access.

## Dashboard and editing experience

The dashboard opens with the editor’s article list, searchable by title and filtered into Drafts, Published and Archived. Each row shows title, status, last saved time and whether unpublished changes exist. A clear New article action opens the editor.

The editing screen centres on writing, with a quiet side panel for publication settings and a search-result preview. Sections are Article, Search & sharing, and Sources & context. Use familiar headings, paragraphs, lists, emphasis, links and image controls. Render validated content safely; do not accept executable HTML, scripts, arbitrary embeds or tracking pixels.

Save draft is separate from Publish. Display actual saving/saved/error state and warn before leaving with unsaved changes. A private preview shows the same article rendering as the public page and is accessible only to an authorized signed-in editor or administrator. Save conflicts must be reported instead of overwriting another browser’s work. Version history permits inspection and restoring a version as a new draft.

## Editable fields

| Group                           | Fields                                                                                                                                                                                                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Article                         | Title, slug, excerpt, article body, category, topic tags, cover image, meaningful image alt text, image caption/credit, author attribution, language, optional related articles. Reading time is calculated.                                                        |
| Search                          | SEO title, meta description, canonical URL override with validation, indexing preference, search topic/intended question. Topic keywords support editorial organization; do not imply that a meta-keywords tag improves Google rankings.                            |
| Sharing                         | Social title and description overrides, social image and alt text, with sensible article-based defaults and a preview.                                                                                                                                              |
| AI discovery and reader context | Concise summary, key takeaways, questions and answers, references with source title/URL/publisher/publication date where known, intended audience, and optional geographic relevance (city/region/country). These are visible content, not hidden keyword stuffing. |
| Author profile                  | Public name, accurate role/qualifications, short bio, photo/alt text, public professional links. No client information or private login email.                                                                                                                      |
| System-managed                  | Owner, draft revision, publication state, first publication time, latest published modification time, published version, publication history and access audit. Editors cannot forge ownership or backdate system publication fields.                                |

## SEO and GEO behaviour

GEO means Generative Engine Optimization here; geographic relevance is additionally supported when truthful and useful to the article. No field or score promises Google placement, rich results or AI citations.

- Server-render article text and metadata. Generate title, description, canonical, robots and Open Graph/Twitter metadata from the published version only.
- Generate BlogPosting/Article, author and breadcrumb structured data that matches the visible page. Serialize JSON-LD safely and use genuine publication/modification timestamps.
- Give published authors public bio pages that identify them consistently with article attribution. Do not expose login email or private account data.
- Include only live, indexable canonical articles in an XML sitemap. Supply an RSS feed from the same publication source. Exclude drafts, private previews, account pages and unpublished content.
- Preserve old URLs using validated redirects when a published slug changes. Prevent collisions and redirect loops. Editing a draft slug must not break the currently published URL.
- FAQs are useful visible content. Do not promise Google FAQ rich results; current Google documentation says the feature has been removed.
- Sources, clear answers, accurate authorship and useful summaries support reader trust and machine understanding. Google does not require special AI-only markup or llms.txt for generative Search visibility.

## Data and publishing

Use separate editorial tables for account memberships, draft articles, immutable article versions, published pointers, slug aliases and media. Keep them distinct from clinical tables. Reuse the existing blog_posts table only after checking deployed data and avoiding destructive assumptions; the existing six static article routes need a deliberate compatibility/migration path.

Public reads select an explicit publication allowlist. Never serialize draft content, private editor email, audit data or account metadata into public responses. Publishing validates content and metadata, checks ownership and an expected draft revision, creates a publication snapshot and updates the live pointer in one database transaction. Concurrent publishing cannot mix content and metadata from different versions. The public list, article, metadata, sitemap and feed all resolve the same published version. Invalidate relevant caches or use fresh public reads after publish/unpublish so a deploy is unnecessary.

Image uploads are type/size limited, decoded and re-encoded to strip metadata. Draft assets stay private. Public access is allowed only for assets referenced by an active published version; knowing an asset ID must not reveal another editor’s draft image. Do not reuse clinical buckets or clinical download routes. Unpublishing can withdraw future public access but cannot recall copies already downloaded by visitors or crawlers.

## Existing content

Inventory and preserve all six current articles, their audio capability, authorship, text and URLs. Do not silently rewrite medical claims or invent citations while converting the publishing system. Conversion must avoid duplicate routes that prevent CMS updates from taking effect. If an article needs editorial correction, present that as an author’s draft change. A database outage must not accidentally restore an article that an editor has unpublished.

## Verification

- Editor provisioning, login, MFA, deactivation and password handling.
- Editor-only identities cannot use any clinical/practice route or read sensitive tables directly.
- Cross-editor draft, preview, mutation and media access is denied, including guessed IDs.
- Drafts and edits to published content remain absent from anonymous HTML, metadata, APIs, sitemap, feed and image routes until published.
- Publishing/unpublishing updates public output without deploying; timestamps and canonical URLs are correct.
- Publish/save races, slug collisions, old-slug redirects, restore-as-draft and failed database writes.
- Safe content/link/image/JSON-LD rendering and rejection of executable content.
- Existing article URL/content regression checks, mobile editor layout, keyboard use and field validation.
- Full application tests, TypeScript checks, production build and dependency audit.

## Rollout

Prepare a reproducible migration and any existing-article import script for Adi. Verify locally using synthetic editorial accounts and articles, not client data. Confirm migrations, Auth configuration and required server settings before deployment. No extra third-party AI API key is required for this publishing system. AI-generated writing and paid integrations are outside this first version.

## Primary guidance consulted

- https://developers.google.com/search/docs/fundamentals/ai-optimization-guide
- https://developers.google.com/search/docs/appearance/structured-data/article
- https://developers.google.com/search/updates
- https://supabase.com/changelog.md
