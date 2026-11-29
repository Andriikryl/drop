/** About page content, taken from the resume. */
export interface Project {
  title: string;
  description: string;
  points: string[];
}

export interface Job {
  period: string;
  role: string;
  company: string;
  place: string;
  description: string;
  projects: Project[];
}

export const about = {
  name: 'Andrii Kryliuk',
  title: 'Front-end developer',
  location: 'Odessa, Ukraine',
  bio: 'Frontend Developer with 3+ years of commercial experience building scalable web applications with Vue 3, Nuxt, TypeScript, and GraphQL. Experienced in designing frontend architecture, developing complex user-facing features, and working with large production codebases and microservice-based backends. Strong background in FSD, state management, GraphQL/Apollo Client, data validation, testing, and modern frontend tooling. Comfortable taking ownership of features from architecture and implementation to integration and delivery.',

  experience: [
    {
      period: '03/2023 — Present',
      role: 'Frontend Developer',
      company: 'ASRP (asrp.tech)',
      place: 'Odessa, Ukraine (Remote)',
      description:
        "Frontend engineer on ASRP's EdTech and scientific-publishing product line: three production Nuxt applications sharing a GraphQL microservice backend (author, public, media, science, shop). Owned frontend architecture end to end — from system design and implementation to integration, testing and delivery.",
      projects: [
        {
          title: 'Web Authoring Platform for Content Creators & Curators — Arcanum 12th',
          description:
            'Enterprise-grade authoring platform for creating, managing and publishing educational content (courses, articles, interactive lessons, homework, video) for authors and curators across 14 locales.',
          points: [
            'Designed and built a flexible visual Course Builder: 20+ nested editing sub-routes, an interactive module/lesson tree and a content-completeness checklist system.',
            'Developed an advanced WYSIWYG editor on Tiptap v3.11 with 15+ custom extensions — dynamic tables, media uploads, code syntax highlighting and an IndexedDB-cached template system.',
            'Built a modular Landing Page Builder with a dynamic theme customizer: 6 layout themes in the OKLCH color space, 7 visual styles, 8 font families.',
            'Modelled complex editing flows with XState v5; data presentation via @tanstack/vue-table, @unovis/vue and vis-network.',
            'Scaled the FSD codebase to ~80 routes and 200+ components with no accumulated technical debt.',
          ],
        },
        {
          title: 'Internationalized EdTech Platform (student-facing) — Arcanum 12th',
          description:
            'High-scale internationalized learning platform — a Nuxt 3 SPA over multiple GraphQL microservices, serving students in 14 language regions: online courses, threaded lessons, a homework system, document archives, research publications and an education-center dashboard.',
          points: [
            'Built and maintained the 5-layer FSD monolith and engineered automated tsx migration scripts that drove the incremental refactoring of legacy systems with zero runtime downtime.',
            'Configured parallel data execution and error tracking across 5 GraphQL microservices, letting each backend scale independently.',
            'Rolled out the strict Result pattern across every Pinia store and repository for compile-time error resilience.',
            'Delivered the multi-locale routing system with cookie-based persistence and 13,000+ lines of localization assets.',
            'Authored the Vitest 4.1 / Vue Test Utils suite covering critical components and business logic.',
          ],
        },
        {
          title: 'ASRP.Media — Official Media Platform',
          description:
            'Public-facing media platform of the ASRP ecosystem (asrp.media): long-form scientific articles, expert interviews and research write-ups with a free/premium content model, serving readers across 14 locales. Acts as the top-of-funnel entry point that feeds the Arcanum 12th learning platform and ASRP Science.',
          points: [
            'Built the server-rendered Nuxt frontend on the shared asrp-media GraphQL microservice — the same service consumed by the Arcanum 12th and ASRP Science clients — reusing the cross-product Repository/Result data layer.',
            'Implemented the content catalog with access-tier filtering (all / free / premium) and publication-date sorting, plus slug-based article routes per content type (/{locale}/interviews/{slug}).',
            'Delivered the monetization layer: premium gating of article content and the subscription flow driving conversion from free readers to paid access.',
            'Built reader engagement features — likes, threaded comments, view and read counters — rendered as part of each article card and detail page.',
            'Shipped the full 14-locale prefix-routing setup (en, es, ru, ua, de, kz, fr, ar, pl, zh, he, it, fa, ko), including RTL layouts for AR, FA and HE.',
            'Handled SSR-side SEO and Open Graph metadata per article route, and wired analytics (GA4 + Yandex Metrika) for funnel tracking.',
          ],
        },
      ],
    },
  ] satisfies Job[],

  skills: [
    { label: 'Core', items: 'TypeScript, JavaScript, Vue 3, Nuxt 3/4, React, Next.js' },
    { label: 'Architecture & State', items: 'Feature-Sliced Design, Pinia, Repository / Service patterns, zustand' },
    { label: 'Data', items: 'GraphQL, Apollo Client, GraphQL Code Generator, Zod' },
    { label: 'UI', items: 'Tailwind CSS, shadcn-vue, Reka UI' },
    { label: 'Testing & Infrastructure', items: 'Vitest, Vue Test Utils, Docker' },
  ],

  education: [
    { period: '12/2020', title: "Master's degree in Psychology", place: 'Odessa I.I. Mechnikov National University, Odessa, Ukraine' },
  ],

  courses: [
    { period: '01/2023', title: 'Hillel (IT School) — FRONT-END-PRO', href: 'https://certificate.ithillel.ua/view/95083924' },
    { period: '07/2022', title: 'Hillel (IT School) — FRONT-END-BASIC', href: 'https://certificate.ithillel.ua/view/58249587' },
  ],

  languages: [
    { label: 'Ukrainian', level: 'Native' },
    { label: 'English', level: 'B2' },
  ],

  contacts: [
    { label: 'Email', href: 'mailto:andreyk557@gmail.com', text: 'andreyk557@gmail.com' },
    { label: 'GitHub', href: 'https://github.com/Andriikryl', text: 'github.com/Andriikryl' },
    { label: 'LinkedIn', href: 'https://www.linkedin.com/in/andrii-kryliuk-773a03178/', text: 'linkedin.com/in/andrii-kryliuk' },
    { label: 'Telegram', href: 'https://t.me/Andrii_Kryliuk', text: 't.me/Andrii_Kryliuk' },
  ],
};
