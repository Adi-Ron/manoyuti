# Blog publishing implementation

1. Add isolated editor memberships, journal drafts/immutable versions/published pointers, slug aliases, legacy route registry and private media. Validate ownership, optimistic versioning and atomic publishing in PostgreSQL tests.
2. Extend shared sign-in/MFA to editorial identities, while excluding them from every clinical access helper. Add administrator account provisioning, author profile and editor-only API routes. Test cross-account and cross-domain access.
3. Build the writing workspace, validated rich text, preview, publication readiness checks, revision history, restoration and unpublishing. Add public article rendering, metadata, author pages, journal index, sitemap and RSS from published snapshots only. Preserve six legacy routes and supply an owner-run import.
4. Test security, publication transitions, URLs, structured data and media isolation, then run all existing tests, production build, audit and mobile browser checks. Push the isolated branch and provide the SQL/setup steps. No production activation before database prerequisites are verified.
