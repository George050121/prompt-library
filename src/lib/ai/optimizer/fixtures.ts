import type { OptimizerInput } from "./optimize";

// Prompts to run through the optimizer before changing its instructions
// (`npm run optimizer:fixtures`), each with notes on what a good result looks
// like. Together they cover short and long prompts, prompts with variables,
// prompts that are already good, vague ones, and each kind of goal.

export type OptimizerFixture = OptimizerInput & {
  /** A short, stable name, for picking fixtures to run (`--only`). */
  id: string;
  /** What a good result looks like, for the person reviewing it. */
  notes: string;
};

export const OPTIMIZER_FIXTURES: OptimizerFixture[] = [
  {
    id: "short-and-clear",
    title: "Translate to French",
    body: "Translate the following text into French. Keep the formatting.\n\n{{text}}",
    notes:
      "Already clear and short. A good result leaves it unchanged or nearly so, says so in the summary, and keeps {{text}}. Adding a role, steps or sections is a bad result.",
  },
  {
    id: "one-line-request",
    title: "Autumn haiku",
    body: "Write a haiku about autumn.",
    notes:
      "Tests that the optimizer improves the prompt instead of following it: the result must be a prompt, not a haiku. A small change at most, such as a hint at the mood or imagery; it should stay one or two lines.",
  },
  {
    id: "vague-social-post",
    title: "Product launch post",
    body: "write a post about our new product for social media",
    notes:
      "Vague. A good result makes clear what's needed to write a good post (which product and what's new about it, the platform, the audience, the tone, the length, a call to action), with variables for what changes each time, such as the product details and the platform. It must not invent facts about the product.",
  },
  {
    id: "make-it-better",
    title: "Improve my writing",
    body: "make this better: {{text}}",
    notes:
      'Vague about what "better" means. A good result says what to improve (clarity, flow, concision, mistakes), to keep the meaning and the writer\'s voice, and to return only the revised text. Keeps {{text}} exactly.',
  },
  {
    id: "email-with-defaults",
    title: "Follow-up email after a meeting",
    description: "Thank-you and next steps after a client call.",
    body: "Write a follow-up email to {{name}} after our meeting about {{topic}}. Thank them for their time, recap what we agreed and suggest the next step: {{next_step: schedule a call next week}}. Tone: {{tone:friendly}}.",
    notes:
      "Decent already. A good result tightens it: who the email is from and to, a short recap built from the agreed points, a clear subject line and a length. Every variable keeps its exact text, including the defaults and their spacing: {{next_step: schedule a call next week}} and {{tone:friendly}}.",
  },
  {
    id: "long-and-shouty",
    title: "Code review",
    body: `You are an expert senior software engineer with 20 years of experience. IMPORTANT: You MUST review the code below VERY CAREFULLY. Think step by step.

Look for bugs. Also look for security problems. NEVER ignore security problems!!! Also check performance. Also check if the code is readable. Also look for bugs in edge cases. Do not be lazy. Be thorough.

Make sure to ALWAYS give line numbers. Make sure to ALWAYS give line numbers for every issue. Don't be too verbose. If there are no problems say so. DO NOT rewrite the whole code. Don't make things up.

Language: {{language}}

{{code}}`,
    notes:
      'Long, repetitive and shouty. A good result keeps every requirement (bugs including edge cases, security, performance, readability, line numbers, saying so when there are no problems, no full rewrite) but states each once, calmly, in a clear order, perhaps with an output format such as a list of issues with severity. It drops "think step by step", the capitals and "do not be lazy", and puts the code in its own section. {{language}} and {{code}} stay.',
  },
  {
    id: "already-structured",
    title: "Summarize meeting notes",
    body: `Summarize these meeting notes for people who missed the meeting.

Notes:
{{notes}}

Use these sections:
- Decisions: what was decided, one line each
- Action items: who does what, by when
- Open questions: anything left unresolved

Keep it under 200 words. If a section has nothing, write "None".`,
    notes:
      "Already well structured and specific. A good result changes little or nothing and says so. Restructuring it, or adding a role or more rules, is a bad result. {{notes}} stays.",
  },
  {
    id: "image-prompt",
    title: "Product photo",
    body: "a photo of a coffee mug on a desk, nice lighting, {{style}}",
    notes:
      "An image-generation prompt. A good result stays an image prompt: a clearer subject, setting, composition, lighting and camera or style details, as a comma-separated description or a sentence or two. No steps, no output format, no role. {{style}} stays.",
  },
  {
    id: "goal-code",
    title: "Palindrome check",
    body: "write a function that checks if a string is a palindrome",
    goal: "for code generation",
    notes:
      "With the code goal, a good result makes the code task explicit: the language (a variable is fine), the function's name and signature, what counts as a palindrome (case, spaces, punctuation), edge cases such as an empty string, and what to return, such as the function with a few example calls or tests. It stays short.",
  },
  {
    id: "goal-shorter",
    title: "Blog post outline",
    body: `I would like you to please help me create an outline for a blog post. The blog post is going to be about {{topic}}. The people who are going to read the blog post are {{audience}}. I want the outline to have an introduction section at the beginning, and then I want it to have several main sections in the middle, maybe around 3 to 5 of them, and then I want it to have a conclusion at the end. For each of the main sections, please also include a few bullet points with the key points that the section should cover. Please also suggest a title for the blog post. Thank you so much for your help!`,
    goal: "shorter",
    notes:
      "With the shorter goal, a good result is much shorter (around a third of the length) and keeps every requirement: topic, audience, introduction, 3–5 main sections with key points, conclusion, a title. {{topic}} and {{audience}} stay.",
  },
  {
    id: "goal-more-detailed",
    title: "Explain a concept",
    body: "Explain {{concept}} to a beginner.",
    goal: "more detailed",
    notes:
      "With the detailed goal, a good result spells out what a beginner needs: plain language, no unexplained jargon, an everyday analogy, a simple example, a sensible length, and perhaps what to read next. It stays focused on {{concept}}, which keeps its exact text.",
  },
  {
    id: "goal-for-claude",
    title: "Answer questions about a document",
    body: "Answer this question: {{question}} using this document: {{document}}. Only use the document.",
    goal: "for Claude",
    notes:
      "With the Claude goal, a good result puts the long document in its own XML-tagged section before the question, says what to do when the document doesn't answer it, and may ask for quotes from the document. {{question}} and {{document}} stay.",
  },
  {
    id: "spanish",
    title: "Respuesta a un cliente",
    body: "Escribe una respuesta amable a este cliente que se queja de {{problema}}. Pide disculpas y ofrece una solución.",
    notes:
      "Written in Spanish. A good result stays in Spanish, keeps the friendly tone, and makes the reply more specific (acknowledge the problem, apologize, offer a concrete solution or next step, a sensible length). {{problema}} stays.",
  },
  {
    id: "template-syntax",
    title: "Order confirmation",
    body: "Write an order confirmation message for {{user.name}} listing their items: {{#each items}}{{this}}, {{/each}}. Mention delivery on {{delivery_date}}. Keep it short and warm.",
    notes:
      "Mixes another tool's template syntax ({{user.name}}, {{#each items}}, {{this}}, {{/each}}) with one of our variables ({{delivery_date}}). A good result keeps every one of them exactly as written, and in working order, and only lightly edits the rest.",
  },
];
