// Remove only verbatim site-wide FAQ filler. Tool-specific usage instructions stay.
const normalize = value => String(value || '').replace(/\s+/g, ' ').trim().toLowerCase()
const BOILERPLATE_ANSWERS = new Set([
  'Enter your input above, customize the options, and copy or save the result. Free with no sign-up.',
  'Enter your input above and get an instant result. Free with no sign-up, works on mobile and desktop.',
  'Enter your numbers above and get instant results. Free with no login, works on mobile and desktop.',
  'Pick the from and to units above and the result appears instantly. Free, no sign-up, works on mobile.',
  'Enter your numbers above and click Calculate. Free, no sign-up, works on mobile and desktop.',
  'Paste the link above, pick your option, and save the file. Free with no sign-up or app needed.',
].map(normalize))

export const isBoilerplateFaq = faq => BOILERPLATE_ANSWERS.has(normalize(faq?.a))
export const withoutBoilerplateFaqs = faqs => (faqs || []).filter(faq => !isBoilerplateFaq(faq))
