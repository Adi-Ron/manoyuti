export interface BlogPostMeta {
  slug: string;
  category: string;
  readTime: string;
  published: string;
  title: string;
  desc: string;
}

export const LEGACY_JOURNAL: BlogPostMeta[] = [
  {
    slug: "what-actually-happens-in-cbt",
    category: "Therapy Explained",
    readTime: "6 min read",
    published: "Updated Nov 2026",
    title: "What happens in CBT?",
    desc: "A gentle guide to cognitive behavioural therapy, from your first conversation to the skills you practise between sessions.",
  },
  {
    slug: "exam-stress-and-sleep",
    category: "Student Wellbeing",
    readTime: "5 min read",
    published: "Nov 2026",
    title: "When exam stress affects your sleep",
    desc: "Understand the connection between academic pressure and sleep, with practical habits to support you through exam season.",
  },
  {
    slug: "ocd-is-more-than-being-tidy",
    category: "Understanding Conditions",
    readTime: "7 min read",
    published: "Nov 2026",
    title: "OCD is more than being tidy",
    desc: "Making sense of obsessions and compulsions, and how exposure and response prevention can support recovery.",
  },
  {
    slug: "pcos-and-mood",
    category: "Women's Mental Health",
    readTime: "6 min read",
    published: "Nov 2026",
    title: "PCOS, hormones and your mood",
    desc: "Explore how PCOS and emotional wellbeing can affect each other, and where psychological support may help.",
  },
  {
    slug: "why-same-argument",
    category: "Relationships",
    readTime: "5 min read",
    published: "Nov 2026",
    title: "Why does the same argument keep coming back?",
    desc: "Look beneath familiar disagreements to understand the needs, fears and patterns that can keep couples feeling stuck.",
  },
  {
    slug: "writing-case-history",
    category: "For Psychology Students",
    readTime: "8 min read",
    published: "Nov 2026",
    title: "Writing a thoughtful clinical case history",
    desc: "A practical starting point for psychology students learning to organise intake notes, case formulations and ethical documentation.",
  },
];
