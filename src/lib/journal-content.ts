export type RichNode = {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  content?: RichNode[];
};
export type AuthorCredit = {
  name: string;
  qualifications: string;
  bio: string;
  slug: string;
  url: string;
  photoId: string;
};
export type JournalDraft = {
  title: string;
  slug: string;
  excerpt: string;
  category: string;
  tags: string[];
  body: RichNode;
  coverId: string;
  coverAlt: string;
  coverCaption: string;
  coverCredit: string;
  seoTitle: string;
  seoDescription: string;
  canonical: string;
  noindex: boolean;
  socialTitle: string;
  socialDescription: string;
  socialImageId: string;
  socialAlt: string;
  summary: string;
  takeaways: string[];
  faqs: Array<{ question: string; answer: string }>;
  references: Array<{
    title: string;
    url: string;
    publisher: string;
    date: string;
  }>;
  audience: string;
  intendedQuestion: string;
  language: string;
  city: string;
  region: string;
  country: string;
  related: string[];
  author: AuthorCredit;
};
export const JOURNAL_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const JOURNAL_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function siteOrigin() {
  return new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000")
    .origin;
}
export function safeWebUrl(value: unknown, allowRelative = false) {
  if (typeof value !== "string" || value.length > 2000) return "";
  if (
    allowRelative &&
    /^\/(?!\/)/.test(value) &&
    !/[\\\s\x00-\x1f]/.test(value)
  )
    return value;
  try {
    const u = new URL(value);
    return ["https:", "http:"].includes(u.protocol) &&
      !u.username &&
      !u.password &&
      !/[\x00-\x1f]/.test(value)
      ? u.toString()
      : "";
  } catch {
    return "";
  }
}
export function emptyJournalDraft(
  author: Partial<AuthorCredit> = {},
): JournalDraft {
  return {
    title: "",
    slug: "",
    excerpt: "",
    category: "Everyday wellbeing",
    tags: [],
    body: { type: "doc", content: [{ type: "paragraph" }] },
    coverId: "",
    coverAlt: "",
    coverCaption: "",
    coverCredit: "",
    seoTitle: "",
    seoDescription: "",
    canonical: "",
    noindex: false,
    socialTitle: "",
    socialDescription: "",
    socialImageId: "",
    socialAlt: "",
    summary: "",
    takeaways: [],
    faqs: [],
    references: [],
    audience: "",
    intendedQuestion: "",
    language: "en-IN",
    city: "",
    region: "",
    country: "",
    related: [],
    author: {
      name: "",
      qualifications: "",
      bio: "",
      slug: "",
      url: "",
      photoId: "",
      ...author,
    },
  };
}
export function nodeText(node: RichNode): string {
  return node.type === "text"
    ? node.text || ""
    : (node.content || [])
        .map(nodeText)
        .join(
          ["doc", "bulletList", "orderedList"].includes(node.type) ? "\n" : " ",
        );
}
export function readingMinutes(draft: JournalDraft) {
  return Math.max(
    1,
    Math.ceil(
      nodeText(draft.body).trim().split(/\s+/).filter(Boolean).length / 200,
    ),
  );
}
export function slugify(title: string) {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 100)
    .replace(/-$/, "");
}
export class JournalValidationError extends Error {}
export function validateJournalDraft(input: unknown): JournalDraft {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    JSON.stringify(input).length > 250000
  )
    throw new JournalValidationError("The article is too large or invalid.");
  const b = input as Record<string, unknown>,
    defaults = emptyJournalDraft();
  const text = (key: string, max: number) => {
    const v = b[key] ?? "";
    if (typeof v !== "string" || v.length > max)
      throw new JournalValidationError(
        `Check ${key.replace(/([A-Z])/g, " $1").toLowerCase()}.`,
      );
    return v.trim();
  };
  const list = (key: string, max: number, length: number) => {
    const v = b[key] ?? [];
    if (
      !Array.isArray(v) ||
      v.length > max ||
      v.some((x) => typeof x !== "string" || x.length > length)
    )
      throw new JournalValidationError(`Check ${key}.`);
    return Array.from(new Set(v.map((x: string) => x.trim()).filter(Boolean)));
  };
  let count = 0;
  function rich(value: unknown, depth = 0): RichNode {
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      depth > 12 ||
      ++count > 6000
    )
      throw new JournalValidationError("Article formatting is too complex.");
    const n = value as RichNode;
    const allowed = [
      "doc",
      "paragraph",
      "heading",
      "text",
      "bulletList",
      "orderedList",
      "listItem",
      "blockquote",
      "horizontalRule",
      "hardBreak",
      "image",
    ];
    if (!allowed.includes(n.type))
      throw new JournalValidationError("Unsupported article formatting.");
    if (n.type === "text") {
      if (typeof n.text !== "string" || n.text.length > 30000)
        throw new JournalValidationError("Check the article text.");
      if (n.marks && !Array.isArray(n.marks))
        throw new JournalValidationError("Invalid formatting.");
      const marks = (n.marks || []).map((m) => {
        if (["bold", "italic", "strike", "underline", "code"].includes(m.type))
          return { type: m.type };
        if (m.type === "link") {
          const href = safeWebUrl(m.attrs?.href, true);
          if (!href)
            throw new JournalValidationError(
              "Use a safe web address for links.",
            );
          return { type: "link", attrs: { href } };
        }
        throw new JournalValidationError("Unsupported text formatting.");
      });
      return { type: "text", text: n.text, ...(marks.length ? { marks } : {}) };
    }
    if (n.type === "image") {
      const src = String(n.attrs?.src || "");
      const match = src.match(
        /^\/api\/journal\/media\/([0-9a-f-]{36})(?:\?preview=1)?$/i,
      );
      if (
        !match ||
        !JOURNAL_UUID.test(match[1]) ||
        typeof n.attrs?.alt !== "string" ||
        n.attrs.alt.length > 300
      )
        throw new JournalValidationError(
          "Upload an article image and add alt text.",
        );
      return {
        type: "image",
        attrs: { src: `/api/journal/media/${match[1]}`, alt: n.attrs.alt },
      };
    }
    if (n.content && !Array.isArray(n.content))
      throw new JournalValidationError("Invalid article structure.");
    const children = (n.content || []).map((child) => rich(child, depth + 1));
    const block = [
      "paragraph",
      "heading",
      "bulletList",
      "orderedList",
      "blockquote",
      "horizontalRule",
      "image",
    ];
    const valid =
      n.type === "doc"
        ? children.every((c) => block.includes(c.type))
        : ["paragraph", "heading"].includes(n.type)
          ? children.every((c) => ["text", "hardBreak"].includes(c.type))
          : ["bulletList", "orderedList"].includes(n.type)
            ? children.every((c) => c.type === "listItem")
            : n.type === "listItem"
              ? children.every((c) =>
                  [
                    "paragraph",
                    "bulletList",
                    "orderedList",
                    "blockquote",
                  ].includes(c.type),
                )
              : n.type === "blockquote"
                ? children.every((c) => block.includes(c.type))
                : children.length === 0;
    if (!valid)
      throw new JournalValidationError("Check the article structure.");
    if (n.type === "heading" && ![2, 3].includes(Number(n.attrs?.level)))
      throw new JournalValidationError(
        "Use heading 2 or 3; the article title is heading 1.",
      );
    return {
      type: n.type,
      ...(n.type === "heading"
        ? { attrs: { level: Number(n.attrs?.level) } }
        : {}),
      ...(n.type === "orderedList" ? { attrs: { start: 1 } } : {}),
      ...(children.length ? { content: children } : {}),
    };
  }
  const body = rich(b.body ?? defaults.body);
  if (body.type !== "doc")
    throw new JournalValidationError("Invalid article document.");
  const slug = text("slug", 100);
  if (
    slug &&
    (!JOURNAL_SLUG.test(slug) ||
      ["authors", "feed", "preview", "rss"].includes(slug))
  )
    throw new JournalValidationError(
      "Use a short lowercase article address with hyphens.",
    );
  const canonical = text("canonical", 2000);
  if (
    canonical &&
    (!safeWebUrl(canonical) || new URL(canonical).protocol !== "https:")
  )
    throw new JournalValidationError("Use an HTTPS canonical URL.");
  const asset = (key: string) => {
    const v = text(key, 36);
    if (v && !JOURNAL_UUID.test(v))
      throw new JournalValidationError("Choose an uploaded image.");
    return v;
  };
  const objectList = (key: string, max: number) => {
    const v = b[key] ?? [];
    if (
      !Array.isArray(v) ||
      v.length > max ||
      v.some((x) => !x || typeof x !== "object" || Array.isArray(x))
    )
      throw new JournalValidationError(`Check ${key}.`);
    return v as Record<string, unknown>[];
  };
  const field = (o: Record<string, unknown>, key: string, max: number) => {
    if (o[key] != null && typeof o[key] !== "string")
      throw new JournalValidationError("Check the source or question fields.");
    const v = String(o[key] || "").trim();
    if (v.length > max)
      throw new JournalValidationError("A source or answer is too long.");
    return v;
  };
  const references = objectList("references", 50).map((o) => {
    const url = field(o, "url", 2000),
      date = field(o, "date", 10);
    if (url && !safeWebUrl(url))
      throw new JournalValidationError("Use a safe source URL.");
    if (
      date &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date)
    )
      throw new JournalValidationError("Check the source publication date.");
    return {
      title: field(o, "title", 200),
      url,
      publisher: field(o, "publisher", 150),
      date,
    };
  });
  const authorInput =
    b.author && typeof b.author === "object"
      ? (b.author as Record<string, unknown>)
      : {};
  const author = {
    name: field(authorInput, "name", 120),
    qualifications: field(authorInput, "qualifications", 200),
    bio: field(authorInput, "bio", 1000),
    slug: field(authorInput, "slug", 100),
    url: field(authorInput, "url", 2000),
    photoId: field(authorInput, "photoId", 36),
  };
  if (
    (author.slug && !JOURNAL_SLUG.test(author.slug)) ||
    (author.url && !safeWebUrl(author.url)) ||
    (author.photoId && !JOURNAL_UUID.test(author.photoId))
  )
    throw new JournalValidationError("Check the author profile.");
  const language = text("language", 20) || "en-IN";
  if (!/^[a-z]{2,3}(?:-[A-Z]{2})?$/.test(language))
    throw new JournalValidationError(
      "Use a language code such as en-IN or hi-IN.",
    );
  if (b.noindex != null && typeof b.noindex !== "boolean")
    throw new JournalValidationError("Check the indexing preference.");
  return {
    title: text("title", 180),
    slug,
    excerpt: text("excerpt", 500),
    category: text("category", 80),
    tags: list("tags", 12, 60),
    body,
    coverId: asset("coverId"),
    coverAlt: text("coverAlt", 300),
    coverCaption: text("coverCaption", 500),
    coverCredit: text("coverCredit", 200),
    seoTitle: text("seoTitle", 180),
    seoDescription: text("seoDescription", 400),
    canonical,
    noindex: b.noindex === true,
    socialTitle: text("socialTitle", 180),
    socialDescription: text("socialDescription", 500),
    socialImageId: asset("socialImageId"),
    socialAlt: text("socialAlt", 300),
    summary: text("summary", 1200),
    takeaways: list("takeaways", 8, 500),
    faqs: objectList("faqs", 15).map((o) => ({
      question: field(o, "question", 250),
      answer: field(o, "answer", 2000),
    })),
    references,
    audience: text("audience", 200),
    intendedQuestion: text("intendedQuestion", 250),
    language,
    city: text("city", 100),
    region: text("region", 100),
    country: text("country", 100),
    related: list("related", 6, 100).map((s) => {
      if (!JOURNAL_SLUG.test(s))
        throw new JournalValidationError(
          "Check the related article addresses.",
        );
      return s;
    }),
    author,
  };
}
export function publicationIssues(d: JournalDraft) {
  const errors: string[] = [];
  if (!d.title || !d.slug || !d.category)
    errors.push("Add a title, article address and category.");
  if (nodeText(d.body).trim().length < 100)
    errors.push("Write at least 100 characters of article content.");
  if (!d.excerpt || !d.seoDescription)
    errors.push("Add an excerpt and search description.");
  if (!d.author.name) errors.push("Add the author’s public name.");
  if (d.coverId && !d.coverAlt)
    errors.push("Describe the cover image with alt text.");
  if (d.socialImageId && !d.socialAlt)
    errors.push("Add alt text for the social image.");
  function checkImages(n: RichNode) {
    if (n.type === "image" && !String(n.attrs?.alt || "").trim())
      errors.push("Add alt text to every article image.");
    n.content?.forEach(checkImages);
  }
  checkImages(d.body);
  if (d.faqs.some((f) => !f.question || !f.answer))
    errors.push("Complete each question and answer.");
  if (d.references.some((r) => !r.title || !r.url))
    errors.push("Complete each reference title and URL.");
  return Array.from(new Set(errors));
}
export function journalAssetIds(d: JournalDraft) {
  const ids = [d.coverId, d.socialImageId, d.author.photoId].filter(Boolean);
  function visit(n: RichNode) {
    if (n.type === "image") {
      const id = String(n.attrs?.src || "")
        .split("/")
        .pop();
      if (id) ids.push(id);
    }
    n.content?.forEach(visit);
  }
  visit(d.body);
  return Array.from(new Set(ids));
}
export function escapeJsonLd(value: unknown) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
