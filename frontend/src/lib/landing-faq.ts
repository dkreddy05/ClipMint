type Translate = (key: string, values?: Record<string, string | number>) => string;

const FAQ_KEYS = ["sources", "selection", "publishing", "watermark", "languages", "selfHost"] as const;

/** Landing page FAQ, shared by the page and its FAQPage structured data. */
export function getLandingFaqs(t: Translate) {
  return FAQ_KEYS.map((key) => ({
    key,
    question: t(`faq.items.${key}.question`),
    answer: t(`faq.items.${key}.answer`),
  }));
}
