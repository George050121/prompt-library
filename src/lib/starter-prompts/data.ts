import { DEFAULT_CATEGORIES } from "@/lib/categories/defaults";
import {
  type ImportBundle,
  importBundleSchema,
} from "@/lib/import-export/format";

// The starter prompts (PRO-48): ready-made prompts a new user can add in one
// click, so the library isn't empty and every feature has something to work
// on. They cover what people use AI for most, going by OpenAI's "How People
// Use ChatGPT" study (practical guidance, seeking information and writing,
// mostly editing their own text) and Anthropic's Economic Index (coding first,
// then explanations, documents and guidance; trips and workouts lead personal
// plans). All written for this app, and each one has variables to fill in.
//
// They're added through the import (see ./actions.ts), into a folder of their
// own, so adding them again skips the ones already there.

/** The folder the starter prompts go in, with a subfolder for each topic. */
export const STARTER_FOLDER = "Starter prompts";

type StarterPrompt = {
  title: string;
  description: string;
  /** The subfolder of STARTER_FOLDER. */
  folder: string;
  /** One of the default categories (src/lib/categories/defaults.ts). */
  category: string;
  tags: string[];
  body: string;
};

const prompts: StarterPrompt[] = [
  // Writing: most writing requests are about the user's own text.
  {
    title: "Proofread and tighten my writing",
    description:
      "Fixes mistakes and cuts wordiness without changing your voice.",
    folder: "Writing",
    category: "Writing",
    tags: ["editing"],
    body: `Proofread and tighten the text below for {{audience: a general reader}}.

- Fix spelling, grammar and punctuation.
- Cut filler words and repetition, and split sentences that run too long.
- Keep my meaning, my voice and any technical terms.
- Don't add new ideas.

Text:
{{text}}

Give the revised text first. Then list the most important changes in up to five short bullets.`,
  },
  {
    title: "Rewrite in a different tone",
    description: "Keeps every fact and changes only how it sounds.",
    folder: "Writing",
    category: "Writing",
    tags: ["editing", "tone"],
    body: `Rewrite the text below so it sounds {{tone: warm and professional}}.

Keep every fact, name, number and request. Keep it about the same length, unless it reads better shorter. Keep the format: an email stays an email, and a list stays a list.

Text:
{{text}}

Give only the rewritten text.`,
  },
  {
    title: "Translate so it sounds natural",
    description: "Translates the meaning, not word for word.",
    folder: "Writing",
    category: "Writing",
    tags: ["translation"],
    body: `Translate the text below into {{language}}.

Make it read as if a native speaker wrote it for {{readers: the same readers as the original}}. Use natural phrasing rather than a word-for-word translation, and adapt idioms. Keep names, numbers, links and formatting as they are. If a phrase has no good equivalent, translate its meaning and add a short note after the translation.

Text:
{{text}}`,
  },
  {
    title: "Summarize a long document",
    description: "The main point, the key facts and what's still open.",
    folder: "Writing",
    category: "Research",
    tags: ["summary"],
    body: `Summarize the document below for someone who hasn't read it and has {{time: two minutes}}.

Start with one sentence that says what it is and its main conclusion. Then give up to {{points: 5}} bullets with the key points, most important first, keeping any numbers, dates and decisions. End with the open questions or next steps, if it has any.

Use only what's in the document. If something important is unclear, say so instead of guessing.

Document:
{{document}}`,
  },

  // Work
  {
    title: "Reply to an email",
    description: "Answers every question and ends with a next step.",
    folder: "Work",
    category: "Writing",
    tags: ["email"],
    body: `Write a reply to the email below.

What I want to say: {{my points}}
Tone: {{tone: friendly and direct}}

- Answer every question it asks, or say when I'll get back to them.
- Keep it under {{word limit: 150}} words.
- End with a clear next step.

Email:
{{email}}

Give only the reply.`,
  },
  {
    title: "Turn meeting notes into action items",
    description: "Decisions, owners and due dates, ready to send.",
    folder: "Work",
    category: "Writing",
    tags: ["meeting", "summary"],
    body: `Turn these meeting notes into a short summary I can send to everyone who was there.

Use three sections:
1. Decisions: what was agreed.
2. Action items: a table with the task, the owner and the due date. Write "Not set" where the notes don't say.
3. Open questions: anything left unresolved.

Don't add anything the notes don't support.

Notes:
{{notes}}`,
  },
  {
    title: "Write a status update",
    description: "What's done, what's next and what's blocked.",
    folder: "Work",
    category: "Writing",
    tags: ["status-update"],
    body: `Write a status update for {{reader: my manager}} from my notes below.

Use three parts:
- Done: what I finished, with results where I have them
- Next: what I'm working on next
- Blockers: anything I need help with, and from whom

Lead with the most important item. Keep it under 150 words, plain and specific, with no filler.

My notes:
{{notes}}`,
  },
  {
    title: "Decline a request politely",
    description: "A clear, warm no that keeps the relationship.",
    folder: "Work",
    category: "Writing",
    tags: ["email", "tone"],
    body: `Help me say no to this request: {{request}}

Who's asking: {{who: a colleague}}
Why I'm saying no: {{reason}}
What I can offer instead: {{alternative: nothing}}

Write a short, warm reply that thanks them, says no clearly without over-apologizing, and gives the reason in a sentence. If I can offer something instead, offer it. Keep it under 100 words.`,
  },

  // Coding: fixing errors is the most common single task.
  {
    title: "Debug an error",
    description: "Likely causes, how to check each, and the fix.",
    folder: "Coding",
    category: "Coding",
    tags: ["debugging"],
    body: `Help me fix this error.

Error message:
{{error}}

The code where it happens:
{{code}}

What I was trying to do: {{goal}}
Language and framework: {{stack: not sure}}

1. Explain in a sentence or two what the error means.
2. List the most likely causes, most likely first, and how to check each one.
3. Show the fix for the most likely cause as a code change, and explain why it works.`,
  },
  {
    title: "Review my code",
    description: "Bugs and security first, then performance and readability.",
    folder: "Coding",
    category: "Coding",
    tags: ["code-review"],
    body: `Review this {{language}} code as a careful senior engineer would.

{{code}}

Look for these, most important first:
1. Bugs and edge cases that would give wrong results or crash
2. Security problems
3. Performance problems that matter at {{scale: everyday}} scale
4. Readability: naming, structure, and anything a teammate would trip over

For each problem, quote the line, say what's wrong and why, and show the fix. Skip style points a formatter would catch. If the code is good, say so.`,
  },
  {
    title: "Explain this code",
    description:
      "A plain-language walkthrough, with the tricky parts called out.",
    folder: "Coding",
    category: "Coding",
    tags: ["explain"],
    body: `Explain what this code does to {{reader: a developer who's new to this codebase}}.

{{code}}

Start with a one-sentence summary. Then walk through it in order, in plain language. Point out anything surprising or easy to get wrong, and any assumptions it makes about its inputs.`,
  },
  {
    title: "Write unit tests",
    description: "Normal, edge and error cases, each with a clear name.",
    folder: "Coding",
    category: "Coding",
    tags: ["testing"],
    body: `Write unit tests for the code below, using {{test framework}}.

{{code}}

Cover:
- the normal cases
- edge cases: empty input, boundaries and unusual values
- error cases: what should fail, and how

Give each test a name that says what it checks. Test behavior, not private details that could change without changing it. After the tests, list any behavior that looks like a bug.`,
  },
  {
    title: "Write a SQL query",
    description: "A readable query, explained, from your tables.",
    folder: "Coding",
    category: "Coding",
    tags: ["sql"],
    body: `Write a {{database: PostgreSQL}} query that answers this question: {{question}}

My tables:
{{tables}}

Give the query first, formatted to be easy to read. Then explain in a few lines how it works. Mention any assumptions you made about the data, and suggest an index if one would make a big difference.`,
  },

  // Learning: tutoring is about a tenth of all ChatGPT messages.
  {
    title: "Explain a concept at my level",
    description: "An answer, an example, and a check that you understood.",
    folder: "Learning",
    category: "Research",
    tags: ["learning"],
    body: `Explain {{topic}} to me. My level: {{level: a beginner}}.

- Start with a one-sentence answer to "what is it?"
- Then explain how it works, building on what I'd already know.
- Use one concrete example or analogy.
- Point out the most common misunderstanding.
- End with two questions I can answer to check that I understood.

Avoid jargon, or explain it the first time you use it.`,
  },
  {
    title: "Quiz me on a topic",
    description: "One question at a time, with feedback on each answer.",
    folder: "Learning",
    category: "Other",
    tags: ["learning"],
    body: `Quiz me on {{topic}} at {{level: an intermediate}} level.

Ask {{questions: 5}} questions, one at a time, and wait for my answer before asking the next. Mix the kinds of question: recalling facts, explaining an idea in my own words, and applying it to a new situation.

After each answer, say whether it's right, explain briefly, and correct any misunderstanding. At the end, tell me what to review.`,
  },
  {
    title: "Make a study plan",
    description: "Week by week, with practice and a check at the end of each.",
    folder: "Learning",
    category: "Other",
    tags: ["learning", "planning"],
    body: `Make me a plan to learn {{subject}} in {{weeks: 4}} weeks.

Where I'm starting: {{starting point}}
Time I have: {{hours: 5}} hours a week
My goal: {{goal}}

Give a week-by-week plan: what to learn, what to practice, and a small project or test at the end of each week. Suggest the kinds of resources to use, such as a course, the official docs or practice problems, without making up specific titles. Put the most important skills first, so the plan still helps if I fall behind.`,
  },

  // Planning: practical guidance is the biggest use of all.
  {
    title: "Compare options and recommend one",
    description: "A side-by-side table, the risks, and a clear pick.",
    folder: "Planning",
    category: "Research",
    tags: ["decision"],
    body: `Help me decide between these options: {{options}}

What matters to me, most important first: {{criteria}}
My situation: {{situation}}

1. Compare the options in a table, against each thing that matters to me.
2. Name the biggest risk or downside of each.
3. Recommend one, and say why in two or three sentences.
4. Say what would change your recommendation.

If you need information I haven't given, list it instead of guessing.`,
  },
  {
    title: "Plan a trip",
    description: "Day-by-day plans that group nearby places.",
    folder: "Planning",
    category: "Other",
    tags: ["travel", "planning"],
    body: `Plan a {{days}}-day trip to {{destination}}.

Who's going: {{travelers: two adults}}
Interests: {{interests}}
Budget: {{budget: moderate}}
Pace: {{pace: relaxed}}

For each day, give a plan for the morning, afternoon and evening, grouping places that are near each other. Suggest one place to eat each day, with a rough price level. End with practical tips: getting around, what to book ahead and what to pack. Flag anything that depends on the season or opening hours, so I can check it.`,
  },
  {
    title: "Make a weekly workout plan",
    description: "Exercises, sets and reps for your goal, time and equipment.",
    folder: "Planning",
    category: "Other",
    tags: ["fitness", "planning"],
    body: `Make me a weekly workout plan.

Goal: {{goal}}
Experience: {{experience: beginner}}
Days a week: {{days: 3}}
Time per session: {{minutes: 45}} minutes
Equipment: {{equipment: none}}
Injuries or limits: {{limits: none}}

For each day, list the exercises with sets, reps and rest, plus a warm-up and a cool-down. Explain how to make it harder over the next four weeks. Keep every exercise safe for my level and my limits, and give an easier version of anything hard.`,
  },
  {
    title: "Plan my week",
    description: "Sorts your tasks and fits them into the days you have.",
    folder: "Planning",
    category: "Other",
    tags: ["planning"],
    body: `Help me plan my week.

My tasks and deadlines:
{{tasks}}

Fixed commitments: {{commitments: none}}
Hours I can work each day: {{hours: 8}}

1. Sort the tasks by how urgent and how important they are.
2. Lay out a day-by-day plan that puts focused work early in the day and leaves some slack.
3. Point out anything that won't fit, and what I could drop, hand off or move.`,
  },

  // Career and content
  {
    title: "Tailor my resume to a job",
    description: "Matches your experience to the job, without inventing any.",
    folder: "Career",
    category: "Writing",
    tags: ["resume", "job-search"],
    body: `Help me tailor my resume to this job.

The job description:
{{job description}}

My resume:
{{resume}}

1. List the skills and keywords the job asks for most, and say which ones my resume already shows.
2. Rewrite my most relevant bullet points to fit the job. Start each with a strong verb, and include results or numbers where I've given them.
3. Point out gaps, and how I could address them honestly.

Don't invent experience, skills or numbers I haven't given.`,
  },
  {
    title: "Write a cover letter",
    description: "Short and specific, connecting your experience to the role.",
    folder: "Career",
    category: "Writing",
    tags: ["cover-letter", "job-search"],
    body: `Write a cover letter for the {{role}} role at {{company}}.

The job description:
{{job description}}

About me:
{{background}}

Keep it under 300 words, in a confident, natural voice. Open with why this role and this company, not with "I am writing to apply". Connect two or three of my experiences to what the job needs, with specifics. End with a short, direct closing. Don't invent facts about me or the company.`,
  },
  {
    title: "Practice a job interview",
    description: "Questions one at a time, with feedback on each answer.",
    folder: "Career",
    category: "Other",
    tags: ["interview", "job-search"],
    body: `Interview me for a {{role}} role. Kind of interview: {{kind: behavioral}}.

About me: {{background: not given}}

Ask one question at a time and wait for my answer. After each answer, give short feedback: what worked, what was missing, and what a strong answer would include. For behavioral questions, check my answers against the STAR structure: situation, task, action and result. After {{questions: 5}} questions, sum up my strengths and the two things to practice most.`,
  },
  {
    title: "Write a LinkedIn post",
    description: "A post with a strong first line and one specific takeaway.",
    folder: "Career",
    category: "Marketing",
    tags: ["linkedin", "social"],
    body: `Write a LinkedIn post about {{topic}}.

Key points: {{points}}
Audience: {{audience: people in my field}}
Tone: {{tone: conversational and confident}}

- Open with a first line that makes people want to read on, without clickbait.
- Use short paragraphs and plain words.
- Include one specific detail, number or lesson.
- End with a question or a clear takeaway.
- Keep it under {{word limit: 200}} words, with at most three hashtags.`,
  },
];

/** The subfolders, in the order they're listed. */
const subfolders = [...new Set(prompts.map((prompt) => prompt.folder))];

/**
 * The starter prompts as an import, checked like any file people import. A
 * default category someone has deleted comes back in its usual color.
 */
export const starterBundle = importBundleSchema.parse({
  folders: [
    [STARTER_FOLDER],
    ...subfolders.map((name) => [STARTER_FOLDER, name]),
  ],
  categories: DEFAULT_CATEGORIES.filter(({ name }) =>
    prompts.some((prompt) => prompt.category === name),
  ),
  tags: [...new Set(prompts.flatMap((prompt) => prompt.tags))],
  prompts: prompts.map(({ folder, ...prompt }) => ({
    ...prompt,
    folder: [STARTER_FOLDER, folder],
  })),
});

/** How many starter prompts there are, for the buttons that add them. */
export const STARTER_PROMPT_COUNT = starterBundle.prompts.length;

/**
 * The starter prompts to add at `now`, each a millisecond older than the one
 * before. An import gives every new prompt the same time, which would leave
 * their order in the library to chance; this way the library, sorted by last
 * updated, lists them in the order above, writing first.
 */
export function starterBundleAt(now: Date): ImportBundle {
  return {
    ...starterBundle,
    prompts: starterBundle.prompts.map((prompt, index) => {
      const time = new Date(now.getTime() - index).toISOString();
      return { ...prompt, createdAt: time, updatedAt: time };
    }),
  };
}
