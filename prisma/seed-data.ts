// Sample library used by prisma/seed.ts. Keys are stable, so re-running the seed
// finds the same records instead of creating duplicates.

export type SeedCategory = { name: string; color: string };

export type SeedFolder = { key: string; name: string; parent?: string };

export type SeedVersion = {
  title?: string; // defaults to the prompt's title
  body: string;
  source?: "MANUAL" | "OPTIMIZED" | "RESTORED";
  note?: string;
  daysAgo: number;
};

export type SeedOptimization = {
  key: string;
  inputVersion: number;
  resultVersion?: number; // set when ACCEPTED
  status: "PENDING" | "ACCEPTED" | "DISCARDED";
  goal?: string;
  optimizedBody: string;
  summary: string;
  changes: { description: string; reason: string }[];
  daysAgo: number;
};

export type SeedPrompt = {
  key: string;
  title: string;
  description?: string;
  folder?: string;
  category?: string;
  tags: string[];
  favorite?: boolean;
  usageCount?: number;
  lastUsedDaysAgo?: number;
  deletedDaysAgo?: number;
  // Oldest first. The last version is the prompt's current text.
  versions: SeedVersion[];
  optimizations?: SeedOptimization[];
};

// The default categories planned for new users (PRO-22).
export const categories: SeedCategory[] = [
  { name: "Writing", color: "blue" },
  { name: "Coding", color: "violet" },
  { name: "Marketing", color: "amber" },
  { name: "Research", color: "emerald" },
  { name: "Image generation", color: "pink" },
  { name: "Other", color: "gray" },
];

export const tags = [
  "email",
  "tone",
  "meeting",
  "summary",
  "code-review",
  "typescript",
  "debugging",
  "sql",
  "testing",
  "blog",
  "seo",
  "social",
  "image",
  "brainstorm",
  "research",
  "quick-win",
];

// Parents are listed before their children.
export const folders: SeedFolder[] = [
  { key: "work", name: "Work" },
  { key: "work-emails", name: "Emails", parent: "work" },
  { key: "work-meetings", name: "Meetings", parent: "work" },
  { key: "dev", name: "Development" },
  { key: "dev-review", name: "Code review", parent: "dev" },
  { key: "dev-debugging", name: "Debugging", parent: "dev" },
  { key: "content", name: "Content" },
  { key: "content-blog", name: "Blog", parent: "content" },
  { key: "content-social", name: "Social media", parent: "content" },
  { key: "personal", name: "Personal" },
];

const followUpV1 =
  "Write a follow-up email to {{name}} about our meeting on {{topic}}. Keep it friendly.";
const followUpV2 = `You are writing a follow-up email after a meeting.

Recipient: {{name}}
Meeting topic: {{topic}}
Tone: {{tone:friendly and professional}}

Write an email that:
1. Thanks them for their time
2. Summarizes the two or three key decisions
3. Lists next steps, each with an owner and a date
4. Ends with one clear, low-effort call to action

Keep it under 150 words. Return only the email, starting with a subject line.`;

const codeReviewV1 =
  "Review this pull request and tell me what's wrong with it:\n\n{{diff}}";
const codeReviewV2 = `You are a senior engineer reviewing a pull request.

Context: {{context:a TypeScript web app}}

Diff:
{{diff}}

Review it for, in order of importance:
1. Bugs and incorrect behavior
2. Security problems (input validation, auth, secrets)
3. Missing tests for new behavior
4. Readability and naming

For each finding, give the file and line, what's wrong, and a concrete fix.
Skip style nits a formatter would catch. If the change looks good, say so briefly.`;

export const prompts: SeedPrompt[] = [
  {
    key: "follow-up-email",
    title: "Follow-up email after a meeting",
    description: "Turns meeting notes into a short follow-up with next steps.",
    folder: "work-emails",
    category: "Writing",
    tags: ["email", "tone"],
    favorite: true,
    usageCount: 14,
    lastUsedDaysAgo: 1,
    versions: [
      { body: followUpV1, daysAgo: 21 },
      {
        body: followUpV2,
        source: "OPTIMIZED",
        note: "Added structure, a word limit and an explicit output format.",
        daysAgo: 20,
      },
    ],
    optimizations: [
      {
        key: "follow-up-structure",
        inputVersion: 1,
        resultVersion: 2,
        status: "ACCEPTED",
        goal: "More structured",
        optimizedBody: followUpV2,
        summary: "Added structure, a word limit and an explicit output format.",
        changes: [
          {
            description: "Listed what the email must cover, in order",
            reason: "Makes the output consistent from one run to the next",
          },
          {
            description: "Added a tone variable with a default",
            reason: "Lets you adjust tone without editing the prompt",
          },
          {
            description: "Limited it to 150 words and asked for a subject line",
            reason: "Follow-ups work best when they're short and ready to send",
          },
        ],
        daysAgo: 20,
      },
    ],
  },
  {
    key: "cold-outreach",
    title: "Cold outreach email",
    description: "A short first email to a potential customer.",
    folder: "work-emails",
    category: "Marketing",
    tags: ["email"],
    usageCount: 3,
    lastUsedDaysAgo: 9,
    versions: [
      {
        body: `Write a cold outreach email to someone at {{company}}.

We make {{product}}. They likely struggle with {{pain_point}}.

Rules:
- Under 120 words
- Lead with their problem, not our product
- One specific, easy call to action (a 15-minute call)
- No buzzwords`,
        daysAgo: 12,
      },
    ],
  },
  {
    key: "decline-request",
    title: "Politely decline a request",
    folder: "work-emails",
    category: "Writing",
    tags: ["email", "tone"],
    usageCount: 5,
    lastUsedDaysAgo: 4,
    versions: [
      {
        body: `Help me decline this request politely but clearly:

{{request}}

My reason (keep it brief in the reply): {{reason}}

Offer an alternative if there's a reasonable one. Keep it warm and under 100 words.`,
        daysAgo: 15,
      },
    ],
  },
  {
    key: "meeting-summary",
    title: "Summarize meeting notes",
    description: "Decisions, action items and open questions from raw notes.",
    folder: "work-meetings",
    category: "Writing",
    tags: ["meeting", "summary"],
    favorite: true,
    usageCount: 22,
    lastUsedDaysAgo: 0,
    versions: [
      { body: "Summarize these meeting notes:\n\n{{notes}}", daysAgo: 30 },
      {
        body: `Summarize these meeting notes:

{{notes}}

Use these sections: Decisions, Action items (owner and due date).`,
        note: "Added action items",
        daysAgo: 25,
      },
      {
        body: `Summarize these meeting notes:

{{notes}}

Use these sections:
- Decisions
- Action items (owner and due date)
- Open questions

Keep each bullet to one line. Don't add anything that isn't in the notes.`,
        note: "Ask for open questions and stick to the notes",
        daysAgo: 6,
      },
    ],
  },
  {
    key: "meeting-agenda",
    title: "Draft a meeting agenda",
    folder: "work-meetings",
    category: "Writing",
    tags: ["meeting"],
    usageCount: 4,
    lastUsedDaysAgo: 11,
    versions: [
      {
        body: `Draft an agenda for a {{duration:30-minute}} meeting.

Goal: {{goal}}
Attendees: {{attendees}}

Give each item a time box and an owner, and end with 5 minutes for next steps.`,
        daysAgo: 18,
      },
    ],
  },
  {
    key: "code-review",
    title: "Review a pull request",
    description: "A prioritized review: bugs first, style last.",
    folder: "dev-review",
    category: "Coding",
    tags: ["code-review", "typescript"],
    favorite: true,
    usageCount: 18,
    lastUsedDaysAgo: 2,
    versions: [
      { body: codeReviewV1, daysAgo: 14 },
      {
        body: codeReviewV2,
        source: "OPTIMIZED",
        note: "Prioritized findings and asked for concrete fixes.",
        daysAgo: 13,
      },
    ],
    optimizations: [
      {
        key: "code-review-priorities",
        inputVersion: 1,
        resultVersion: 2,
        status: "ACCEPTED",
        goal: "For code",
        optimizedBody: codeReviewV2,
        summary: "Prioritized findings and asked for concrete fixes.",
        changes: [
          {
            description: "Gave the model a reviewer role and project context",
            reason: "Reviews are more relevant when the model knows the stack",
          },
          {
            description: "Ranked what to look for, bugs and security first",
            reason: "Surfaces the important problems before style comments",
          },
          {
            description: "Asked for file, line and a fix for each finding",
            reason: "Makes every comment actionable",
          },
        ],
        daysAgo: 13,
      },
    ],
  },
  {
    key: "explain-code",
    title: "Explain code to a new teammate",
    folder: "dev-review",
    category: "Coding",
    tags: ["code-review"],
    usageCount: 6,
    lastUsedDaysAgo: 8,
    versions: [
      {
        body: `Explain this {{language}} code to a new teammate who knows programming but not this codebase:

{{code}}

Start with a one-sentence summary, then walk through it step by step. Point out anything surprising.`,
        daysAgo: 10,
      },
    ],
  },
  {
    key: "debug-error",
    title: "Debug an error message",
    folder: "dev-debugging",
    category: "Coding",
    tags: ["debugging"],
    usageCount: 9,
    lastUsedDaysAgo: 3,
    versions: [
      {
        body: `I'm getting this error:

{{error}}

What I was doing: {{context}}

List the most likely causes, most likely first. For each, say how to confirm it and how to fix it.`,
        daysAgo: 16,
      },
    ],
  },
  {
    key: "regex",
    title: "Explain a regular expression",
    description: "No variables: paste the regex after the prompt.",
    folder: "dev-debugging",
    category: "Coding",
    tags: ["quick-win"],
    usageCount: 2,
    lastUsedDaysAgo: 19,
    versions: [
      {
        body: `Explain the regular expression I paste after this message.

Break it into parts and say what each part matches. Then give three strings it matches and three it doesn't, and point out any edge cases it gets wrong.`,
        daysAgo: 24,
      },
    ],
  },
  {
    key: "sql-query",
    title: "Write a SQL query",
    folder: "dev",
    category: "Coding",
    tags: ["sql"],
    usageCount: 7,
    lastUsedDaysAgo: 5,
    versions: [
      {
        body: `Write a PostgreSQL query that answers: {{question}}

Schema:
{{schema}}

Explain any joins, and point out if an index would help.`,
        daysAgo: 17,
      },
    ],
  },
  {
    key: "unit-tests",
    title: "Write unit tests for a function",
    folder: "dev",
    category: "Coding",
    tags: ["typescript", "testing"],
    usageCount: 4,
    lastUsedDaysAgo: 7,
    versions: [
      {
        body: `Write {{framework:Vitest}} unit tests for this function:

{{code}}

Cover normal inputs, edge cases and errors. Use clear test names that describe the behavior.`,
        daysAgo: 9,
      },
    ],
  },
  {
    key: "blog-outline",
    title: "Blog post outline",
    folder: "content-blog",
    category: "Writing",
    tags: ["blog", "seo"],
    usageCount: 6,
    lastUsedDaysAgo: 6,
    versions: [
      {
        body: "Write an outline for a blog post about {{topic}}.",
        daysAgo: 28,
      },
      {
        body: `Write an outline for a blog post about {{topic}} for {{audience:developers}}.

Include a working title, a one-paragraph hook, 4–6 section headings with two bullet points each, and a closing call to action.`,
        note: "Added audience and a clearer structure",
        daysAgo: 22,
      },
    ],
  },
  {
    key: "seo-meta",
    title: "SEO title and meta description",
    folder: "content-blog",
    category: "Marketing",
    tags: ["seo", "quick-win"],
    usageCount: 3,
    lastUsedDaysAgo: 12,
    versions: [
      {
        body: `Write five SEO title options (under 60 characters) and five meta descriptions (under 155 characters) for this page:

{{page_summary}}

Target keyword: {{keyword}}`,
        daysAgo: 20,
      },
    ],
    optimizations: [
      {
        key: "seo-meta-shorter",
        inputVersion: 1,
        status: "DISCARDED",
        goal: "Shorter",
        optimizedBody:
          "Write 5 SEO titles (<60 chars) and 5 meta descriptions (<155 chars) for: {{page_summary}}. Keyword: {{keyword}}.",
        summary: "Compressed the prompt into a single sentence.",
        changes: [
          {
            description: "Merged everything into one sentence",
            reason: "Shorter prompts are quicker to scan",
          },
        ],
        daysAgo: 12,
      },
    ],
  },
  {
    key: "linkedin-post",
    title: "LinkedIn post from an article",
    folder: "content-social",
    category: "Marketing",
    tags: ["social"],
    usageCount: 5,
    lastUsedDaysAgo: 10,
    versions: [
      {
        body: `Turn this article into a LinkedIn post:

{{article}}

Open with a hook in the first line, share one concrete takeaway, and end with a question. No hashtags in the body; add three relevant hashtags at the end.`,
        daysAgo: 13,
      },
    ],
  },
  {
    key: "short-thread",
    title: "Turn notes into a short thread",
    folder: "content-social",
    category: "Marketing",
    tags: ["social", "summary"],
    usageCount: 1,
    lastUsedDaysAgo: 26,
    versions: [
      {
        body: `Turn the notes I paste after this message into a thread of five short posts.

Each post should stand on its own and be under 280 characters. Number them, and make the first one a hook.`,
        daysAgo: 27,
      },
    ],
  },
  {
    key: "product-photo",
    title: "Product photo prompt",
    folder: "content",
    category: "Image generation",
    tags: ["image"],
    usageCount: 8,
    lastUsedDaysAgo: 4,
    versions: [
      {
        body: `Product photo of {{product}}, centered, on {{setting:a bright, minimal studio background}}.
Soft diffused light, subtle shadow, shot on a 50mm lens, high detail, no text or logos.`,
        daysAgo: 11,
      },
    ],
  },
  {
    key: "logo-concepts",
    title: "Logo concept ideas",
    category: "Image generation",
    tags: ["image", "brainstorm"],
    usageCount: 2,
    lastUsedDaysAgo: 15,
    versions: [
      {
        body: `Suggest five logo concepts for {{brand}}, a {{industry}} company.

For each: the core idea, shapes and colors, and why it fits. Then write an image-generation prompt for the strongest one.`,
        daysAgo: 19,
      },
    ],
  },
  {
    key: "paper-summary",
    title: "Summarize a research paper",
    description: "A plain-language summary with methods and limitations.",
    category: "Research",
    tags: ["research", "summary"],
    favorite: true,
    usageCount: 11,
    lastUsedDaysAgo: 2,
    versions: [
      {
        body: `Summarize this research paper for someone smart but outside the field:

{{paper}}

Cover: the question, the method, the main result (with numbers), and the limitations. End with one sentence on why it matters.`,
        daysAgo: 23,
      },
    ],
  },
  {
    key: "compare-options",
    title: "Compare options and recommend one",
    folder: "personal",
    category: "Research",
    tags: ["research"],
    usageCount: 3,
    lastUsedDaysAgo: 14,
    versions: [
      {
        body: `Compare these options: {{options}}

Judge them on: {{criteria}}

Show a short table, then recommend one and say what would change your mind.`,
        daysAgo: 8,
      },
    ],
  },
  {
    key: "product-names",
    title: "Brainstorm product names",
    category: "Marketing",
    tags: ["brainstorm"],
    usageCount: 1,
    lastUsedDaysAgo: 29,
    versions: [
      {
        body: `Brainstorm 15 names for {{product_description}}.

Mix styles: descriptive, invented, and metaphorical. Mark the three you'd shortlist and why.`,
        daysAgo: 29,
      },
    ],
  },
  {
    key: "plan-week",
    title: "Plan my week",
    folder: "personal",
    category: "Other",
    tags: ["quick-win"],
    usageCount: 0,
    versions: [
      {
        body: `Help me plan my week.

My goals: {{goals}}
Fixed commitments: {{commitments}}

Suggest a day-by-day plan with focus blocks, and flag anything that won't fit.`,
        daysAgo: 2,
      },
    ],
  },
  {
    key: "old-writing-helper",
    title: "Old: generic writing helper",
    description: "Replaced by more specific prompts. In the trash.",
    tags: [],
    usageCount: 1,
    lastUsedDaysAgo: 40,
    deletedDaysAgo: 3,
    versions: [{ body: "Make this text better: {{text}}", daysAgo: 45 }],
  },
];
