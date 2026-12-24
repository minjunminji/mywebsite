// Pure data model for the nav-driven story. No React here.
// Content + asset paths are consumed by StoryPlayer.

import type { RebaseState } from './rebaseScene';

// --- Frame asset lists (webp) ---
export const landingFrames = [
  '/Animation/landingloop1.webp',
  '/Animation/landingloop2.webp',
  '/Animation/landingloop3.webp',
  '/Animation/landingloop4.webp',
] as const;

export const trainSequenceFrames = Array.from(
  { length: 20 },
  (_, i) => `/Animation/train${i + 1}.webp`,
);

export const trainLoopFrames = [
  '/Animation/trainloop1.webp',
  '/Animation/trainloop2.webp',
  '/Animation/trainloop3.webp',
  '/Animation/trainloop4.webp',
] as const;

export const aboutFrames = [
  '/Animation/aboutloop1.webp',
  '/Animation/aboutloop2.webp',
  '/Animation/aboutloop3.webp',
  '/Animation/aboutloop4.webp',
] as const;

export const trans1Frames = Array.from({ length: 25 }, (_, i) => `/Animation/1trans${i + 1}.webp`);
export const trans2Frames = Array.from({ length: 22 }, (_, i) => `/Animation/2trans${i + 1}.webp`);
export const turnstileFrames = Array.from({ length: 6 }, (_, i) => `/Animation/turnstile${i + 1}.webp`);
export const turnstileBackgroundFrame = '/turnstile_background.webp';
export const turnstileBackgroundFrameTwo = '/turnstile_background_2.png';

export const projectStills = {
  thisWebsite: '/Animation/thiswebsite.webp',
  rebase: '/Animation/rebase.webp',
  mango: '/Animation/mango.webp',
} as const;

export const ABOUT_REFERENCE_IMAGE = '/about_ref.webp';

// --- Stops: the flat, ordered player timeline ---
export type StopId = 'landing' | 'about' | 'thisWebsite' | 'rebase' | 'mango' | 'experience' | 'play';

export type Stop = {
  id: StopId;
  loop?: readonly string[]; // animated rest frames (landing, about)
  still?: string; // static rest frame (projects)
  isProject?: boolean;
  isExperience?: boolean;
  isPlay?: boolean;
};

export const STOPS: readonly Stop[] = [
  { id: 'landing', loop: trainLoopFrames },
  { id: 'about', loop: aboutFrames },
  { id: 'thisWebsite', still: projectStills.thisWebsite, isProject: true },
  { id: 'rebase', still: projectStills.rebase, isProject: true },
  { id: 'mango', still: projectStills.mango, isProject: true },
  { id: 'experience', isExperience: true },
  { id: 'play', isPlay: true },
];

// SEGMENTS[i] connects STOPS[i] -> STOPS[i+1]
export const SEGMENTS: readonly (readonly string[])[] = [
  trans1Frames, // landing -> about
  trans2Frames, // about -> thisWebsite
  turnstileFrames, // thisWebsite -> rebase
  turnstileFrames, // rebase -> mango
  [], // mango -> experience (generated morph, not frames)
  [], // experience -> play (the brain has its own entrance)
];

export const stopIndexById = (id: StopId): number => STOPS.findIndex((s) => s.id === id);
export const firstProjectIndex = STOPS.findIndex((s) => s.isProject);
export const isProjectStop = (index: number): boolean => STOPS[index]?.isProject === true;
export const isExperienceStop = (index: number): boolean =>
  STOPS[index]?.isExperience === true;
export const isPlayStop = (index: number): boolean => STOPS[index]?.isPlay === true;
/** Stops that draw themselves, with no hand-drawn frame behind them. */
export const isSelfDrawnStop = (index: number): boolean => isExperienceStop(index) || isPlayStop(index);

// --- Nav: the name (home/landing) + about + projects (expands into its 3 children) ---
export type NavChild = { stopId: StopId; label: string };
export type NavEntry = { label: string; stopId: StopId; children?: readonly NavChild[] };

export const NAV: readonly NavEntry[] = [
  { label: 'ryan kim', stopId: 'landing' },
  { label: 'about', stopId: 'about' },
  {
    label: 'projects',
    stopId: 'thisWebsite',
    children: [
      { stopId: 'thisWebsite', label: 'this website' },
      { stopId: 'rebase', label: 'rebase' },
      { stopId: 'mango', label: 'mango' },
    ],
  },
  { label: 'experience', stopId: 'experience' },
  { label: 'play', stopId: 'play' },
];

// --- About text + timing (consumed by StoryPlayer) ---

/** The hobbies line, split around the word that summons the piano player.
 *  Kept as parts so the trigger can be its own element without the renderer
 *  string-searching the copy. */
export const ABOUT_PIANO_LINE = {
  before: 'in my spare time, i like to play ',
  trigger: 'piano',
  after: ', cook, and play soccer',
} as const;

/** Which ABOUT_LINES entry carries the trigger. */
export const ABOUT_PIANO_LINE_INDEX = 2;

export const ABOUT_LINES = [
  "hi, i'm ryan 👋",
  "i'm a junior computer engineering student at the university of british columbia, and i love building things that make me or other people happy",
  `${ABOUT_PIANO_LINE.before}${ABOUT_PIANO_LINE.trigger}${ABOUT_PIANO_LINE.after}`,
] as const;

// About reveal: three fade groups (intro, body, hint). Each fades over
// ABOUT_FADE_DURATION_MS, then waits ABOUT_GROUP_GAP_MS before the next begins.
export const ABOUT_INITIAL_DELAY_MS = 200;
export const ABOUT_FADE_DURATION_MS = 600;
export const ABOUT_GROUP_GAP_MS = 800;

// --- Project content ---
// A project reads as one continuous block of text, lit one chunk at a time as
// it scrolls past the reading spot (see ProjectReader). A chunk is usually one
// sentence, sometimes two short ones; the copy declares the breaks, the
// renderer never splits text itself.

// A run of text in a chunk; `action` makes it an in-page trigger.
export type ProjectBodySegment = { text: string; action?: 'shaderExplainer' };

/** Live, interactive components that can stand in for an image or video. */
export type ProjectComponentId = 'sceneFrames' | 'rebaseBlobs';

/** Media a chunk brings onto the left of the screen while it's lit. Width and
 *  height are the intrinsic size, used for the frame's aspect ratio before the
 *  media loads. */
export type ProjectMedia =
  | { kind: 'image'; src: string; alt: string; width: number; height: number }
  | { kind: 'video'; src: string; title: string; posterSrc?: string; width: number; height: number }
  | {
      kind: 'component';
      id: ProjectComponentId;
      label: string;
      width: number;
      height: number;
      /** Which moment the component should show. Changing it morphs the
       *  component in place; it doesn't count as new media. */
      state?: string;
    };

export type ProjectChunk = {
  /** Plain text, or runs when part of it is interactive. */
  text: string | readonly ProjectBodySegment[];
  /** Media to bring on while this chunk is lit. Left out, the media before it
   *  stays up; `null` clears it from here on. */
  media?: ProjectMedia | null;
};

export type ProjectContent = {
  key: 'thisWebsite' | 'rebase' | 'mango';
  title: string;
  techStack: readonly string[];
  chunks: readonly ProjectChunk[];
  linkHref?: string;
};

/** A chunk's text as plain runs. */
export function chunkSegments(chunk: ProjectChunk): readonly ProjectBodySegment[] {
  return typeof chunk.text === 'string' ? [{ text: chunk.text }] : chunk.text;
}

const SCREENSHOT = { width: 1920, height: 1038 } as const;

/** The rebase diagram at one of its moments (see rebaseScene.ts). */
const rebaseScene = (state: RebaseState): ProjectMedia => ({
  kind: 'component',
  id: 'rebaseBlobs',
  state,
  label: 'Diagram of rebase: resume files become reusable experience blobs, tailored into a resume',
  width: 16,
  height: 10,
});

export const PROJECT_CONTENT: readonly ProjectContent[] = [
  {
    key: 'thisWebsite',
    title: 'this website',
    techStack: ['Next.js', 'React', 'TypeScript', 'WebGL2'],
    chunks: [
      { text: 'remember painting over my drawing on the about page?' },
      {
        text: [
          { text: "that's a custom webgl2 shader i wrote. " },
          { text: "here's how it works →", action: 'shaderExplainer' },
        ],
      },
      {
        text: 'my old portfolio was a hand-drawn interactive view of my own desk, but it felt static.',
        media: { kind: 'image', src: '/oldwebsite.webp', alt: 'My old portfolio website', ...SCREENSHOT },
      },
      {
        text: 'so i rebuilt it as an animated hand-drawn world you navigate, where each section is its own scene.',
        media: {
          kind: 'video',
          src: '/animationtimelapse.mp4',
          title: 'Timelapse of drawing the scenes',
          posterSrc: '/oldwebsite.webp',
          width: 1280,
          height: 720,
        },
      },
      {
        text: 'i challenged myself to learn animation and built a custom frame-by-frame scene system in next.js + react.',
        media: { kind: 'component', id: 'sceneFrames', label: 'The landing scene, frame by frame', width: 16, height: 10 },
      },
      {
        text: 'clicking through the nav plays the hand-drawn sequences forward or backward to move you from one place to the next.',
      },
      { text: 'this project is where my love for illustration, design, and frontend engineering all meet.', media: null },
    ],
  },
  {
    key: 'rebase',
    title: 'rebase',
    techStack: ['React.js', 'Next.js', 'Supabase', 'Typst', 'Inngest', 'Redis'],
    linkHref: 'https://www.tryrebase.io/',
    chunks: [
      { text: 'rebase is a resume builder that treats your career like a database, not a document.' },
      {
        text: 'most people keep a folder of near-identical resumes, one for every job they apply to.',
        media: rebaseScene('files'),
      },
      {
        text: 'i designed rebase around one idea: every experience should live exactly once.',
        media: rebaseScene('blobs'),
      },
      {
        text: 'each experience is a "blob": everything you did in that role, written as loosely as you want.',
        media: rebaseScene('baseContent'),
      },
      {
        text: 'polished phrasings sit on top as "bullet versions" you can reuse on any resume.',
        media: rebaseScene('versions'),
      },
      { text: 'a resume, then, is just a view: a few blobs picked for one job.', media: rebaseScene('view') },
      {
        text: 'paste a job description, and the model of your choice picks your most relevant blobs.',
        media: rebaseScene('tailor'),
      },
      {
        text: "then it writes fresh bullets from the full base content, not last time's wording.",
        media: rebaseScene('bullets'),
      },
      { text: "but bullets are only as good as what's behind them.", media: rebaseScene('vague') },
      {
        text: '"refine" spots vague blobs and asks you pointed questions about them.',
        media: rebaseScene('refine'),
      },
      {
        text: 'your answers turn into specifics, which cut down hallucination a lot.',
        media: rebaseScene('refined'),
      },
      {
        text: '"quick add" lets you log a win the moment it happens, before you forget it.',
        media: rebaseScene('quickAdd'),
      },
      {
        text: 'everything renders through a custom typst engine, compiled in the browser with webassembly.',
        media: rebaseScene('typst'),
      },
      {
        text: 'so the live preview is exactly the pdf you download.',
        media: { kind: 'image', src: '/rebase3.webp', alt: 'Rebase editor with live resume preview', ...SCREENSHOT },
      },
      { text: "it's in private beta now, with 20+ users building their resumes on it.", media: null },
    ],
  },
  {
    key: 'mango',
    title: 'mango',
    techStack: ['Python', 'PyAutoGUI', 'OpenCV', 'MediaPipe'],
    linkHref: 'https://devpost.com/software/mango-full-body-gesture-control-for-any-game',
    chunks: [
      {
        text: 'mango turns any webcam into a full-body game controller.',
        media: {
          kind: 'video',
          src: '/mango.mp4',
          title: 'Mango full-body gesture control demo',
          posterSrc: '/mango-poster.jpg',
          width: 1150,
          height: 720,
        },
      },
      { text: 'you play minecraft with your whole body, no vr headset or external sensors needed.' },
      { text: 'mediapipe tracks your body from the camera in real time.' },
      { text: 'each movement maps straight to a keyboard or mouse input, so it works with any game.' },
      { text: 'we built it in 12 hours with opencv, mediapipe, and python.' },
      {
        text: 'it won 1st place at hellohacks 2025.',
        media: {
          kind: 'image',
          src: '/mango-hellohacks.webp',
          alt: 'The mango team holding first place certificates at HelloHacks 2025',
          width: 1280,
          height: 853,
        },
      },
    ],
  },
];

// --- Experience content (text-only stop) ---
export type ExperienceRole = {
  key: string;
  company: string;
  href: string; // the company's site
  title: string;
  description?: string; // one line; left out until there's work to describe
};

/** Roles under the year they start, newest first. */
export const EXPERIENCE: readonly { year: string; roles: readonly ExperienceRole[] }[] = [
  {
    year: '2027',
    roles: [
      {
        key: 'tessera',
        company: 'tessera labs',
        href: 'https://tesseralabs.ai/',
        title: 'incoming product design intern',
      },
    ],
  },
  {
    year: '2026',
    roles: [
      {
        key: 'superpilot',
        company: 'superpilot labs',
        href: 'https://www.superpilot.com/',
        title: 'software engineering intern',
        description: 'building AI agents and infrastructure that turn creative briefs into custom e-commerce storefronts',
      },
      {
        key: 'shopify',
        company: 'shopify',
        href: 'https://www.shopify.com/',
        title: 'software engineering intern',
        description:
          'built AI-powered storefront creation and merchant onboarding experiences for the shopify admin mobile app',
      },
      {
        key: 'sailbot-lead',
        company: 'ubc sailbot',
        href: 'https://www.ubcsailbot.org/',
        title: 'software web lead',
        description: 'leading the design and development of a unified recruiting platform across three engineering teams',
      },
    ],
  },
  {
    year: '2025',
    roles: [
      {
        key: 'sailbot-developer',
        company: 'ubc sailbot',
        href: 'https://www.ubcsailbot.org/',
        title: 'software developer',
        description: 'built a real-time vessel tracking system, saving $25k annually in third-party service costs',
      },
      {
        key: 'paladin',
        company: 'paladin technologies',
        href: 'https://www.paladintechnologies.com/',
        title: 'systems engineering intern',
        description:
          'automated geospatial data processing for a citywide security infrastructure upgrade spanning 250+ sites',
      },
    ],
  },
];

// --- Play content (the brain; see components/play) ---
export type HobbyKey = 'piano' | 'cooking' | 'soccer' | 'valorant' | 'music';

/** A run of text: `strong` for the names worth skimming to, `href` for a link. */
export type HobbySegment = { text: string; strong?: boolean; href?: string };

export type HobbyPhoto = { src: string; alt: string; caption: string; width: number; height: number };

/** The poster is the video's first frame, so starting it doesn't jump. The label
 *  is for screen readers only. */
export type HobbyVideo = { src: string; poster: string; label: string; width: number; height: number };

export type Hobby = {
  key: HobbyKey;
  body: readonly HobbySegment[];
  photo?: HobbyPhoto;
  video?: HobbyVideo;
};

/** In the order the brain shows them; each one's key is also its title. */
export const HOBBIES: readonly Hobby[] = [
  {
    key: 'piano',
    body: [
      { text: 'my favourite composer is ' },
      { text: 'chopin', strong: true },
      { text: '. some of my favourite works of his are ' },
      { text: 'ballade 4', strong: true },
      { text: ', ' },
      { text: 'andante spianato et grande polonaise brillante', strong: true },
      { text: ', and the ' },
      { text: 'first piano concerto', strong: true },
      { text: ". lately, i've been listening to " },
      { text: "liszt's petrarch sonnet 104", strong: true },
      { text: '!' },
    ],
    photo: {
      src: '/play/piano.webp',
      alt: 'Ryan at a grand piano on stage, with the string section behind',
      caption: "me performing chopin's piano concerto no. 1 with the VAMSO orchestra",
      width: 1280,
      height: 722,
    },
  },
  {
    key: 'cooking',
    body: [
      { text: "i've always loved to cook all kinds of cuisines. in particular, i like making " },
      { text: 'french', strong: true },
      { text: ' and ' },
      { text: 'japanese', strong: true },
      { text: ' food.' },
    ],
    photo: {
      src: '/play/cooking.webp',
      alt: 'Collage of making beef bourguignon: raw beef, carrots, the pan and the pot, the plated dish, and a sliced loaf',
      caption: 'beef bourguignon and focaccia',
      width: 1280,
      height: 868,
    },
  },
  {
    key: 'soccer',
    body: [
      { text: "i've played club soccer from kindergarten to grade 12, and am the captain of " },
      { text: 'stiego FC', strong: true },
      { text: ", UBC's 2x intramural soccer champions. i support " },
      { text: 'tottenham', strong: true },
      { text: ', and my favourite player right now is ' },
      { text: 'james maddison', strong: true },
      { text: '.' },
    ],
    photo: {
      src: '/play/soccer.webp',
      alt: 'The seven players of Stiego FC in champion shirts, holding the trophy in front of a goal',
      caption: 'stiego FC winning back-to-back championships!',
      width: 1280,
      height: 853,
    },
  },
  {
    key: 'valorant',
    body: [
      { text: 'i peaked ' },
      { text: 'immortal #4000 NA', strong: true },
      { text: ' in A26V3, and played ' },
      { text: 'jett/clove', strong: true },
      { text: ' to get there. now i just play casually. ' },
      {
        text: 'my tracker',
        href: 'https://tracker.gg/valorant/profile/riot/chuchubluu%23pika/overview?platform=pc&playlist=competitive&season=d816f426-48ea-f052-117f-9697a155b319',
      },
    ],
    video: {
      src: '/play/valorant.mp4',
      poster: '/play/valorant.webp',
      label: "Ryan's valorant clips",
      width: 1280,
      height: 720,
    },
  },
  {
    key: 'music',
    body: [
      { text: "i love all kinds of music. if i had to pick 5 artists, it'd be " },
      { text: 'fujii kaze', strong: true },
      { text: ', ' },
      { text: 'wave to earth', strong: true },
      { text: ', ' },
      { text: 'bruno mars', strong: true },
      { text: ', ' },
      { text: 'ILLIT', strong: true },
      { text: ', and ' },
      { text: 'YOASOBI', strong: true },
      { text: '.' },
    ],
    photo: {
      src: '/play/music.webp',
      alt: 'A band holding hands and raising their arms on stage, seen from the crowd',
      caption: 'me at the wave to earth concert in vancouver',
      width: 1280,
      height: 853,
    },
  },
];

export type SocialLink = {
  key: 'linkedin' | 'github';
  /** Accessible name for the icon link. */
  label: string;
  href: string;
  /** Icon asset under /public. */
  icon: string;
};

export const SOCIAL_LINKS: readonly SocialLink[] = [
  {
    key: 'linkedin',
    label: 'LinkedIn',
    href: 'https://www.linkedin.com/in/ryankim373/',
    icon: '/linkedin.png',
  },
  {
    key: 'github',
    label: 'GitHub',
    href: 'https://github.com/minjunminji/',
    icon: '/github.png',
  },
];

// ===== TLDR takeover =====
// A run of text in a bullet; `href` (when present) makes that run an inline link.
export type TldrSegment = { text: string; href?: string };

export type TldrFooterLink = {
  key: 'github' | 'linkedin' | 'email';
  /** Accessible name for the icon link. */
  label: string;
  href: string;
  /** Icon asset under /public; omitted for email, which renders an inline SVG. */
  icon?: string;
};

export const TLDR_NAME = 'ryan kim';

// First-person rundown, akylai.xyz-style. Each bullet is a list of segments so
// inline links (the chopin concerto) live in data, not hardcoded JSX. The
// favorite-artists line is static for now; when a Spotify top-artists feed lands
// it swaps to "on repeat this month: …" — see 2026-07-21-tldr-takeover-design.md.
export const TLDR_BULLETS: readonly (readonly TldrSegment[])[] = [
  [{ text: 'vancouver, canada' }],
  [{ text: 'SWE intern at Superpilot Labs' }],
  [
    {
      text:
        'computer engineering at ubc (c.o. 2028) and ubc presidential scholar',
    },
  ],
  [
    {
      text:
        'prev. SWE intern at shopify, doing mobile development for the merchant admin app',
    },
  ],
  [
    {
      text:
        'leading a team of 7 at ubc sailbot, currently building an internal hiring portal',
    },
  ],
  [
    { text: 'built ' },
    { text: 'rebase', href: 'https://www.tryrebase.io/' },
    {
      text:
        ', an AI-native career dashboard',
    },
  ],
  [
    {
      text:
        'i like building things that live between engineering and design',
    },
  ],
  [{ text: 'valorant peak immortal #4000' }],
  [
    { text: "i play piano; my favorite composer is chopin. here's me " },
    {
      text: 'performing his first piano concerto',
      href: 'https://youtu.be/QSbZHTvbjR4',
    },
    { text: ' with the VAMSO orchestra' },
  ],
  [{ text: 'some of my favorite artists are fujii kaze, wave to earth, and exo' }],
];

export type MobileTldrSection = {
  label: 'about' | 'now' | 'selected work' | 'previously' | 'outside work';
  body: readonly TldrSegment[];
};

// Mobile is the whole portfolio, so its copy is grouped for scanning rather
// than mirroring the desktop overlay's quick list.
export const MOBILE_TLDR_SECTIONS: readonly MobileTldrSection[] = [
  {
    label: 'about',
    body: [
      {
        text: 'computer engineering student at ubc building things that live between engineering and design',
      },
    ],
  },
  {
    label: 'now',
    body: [
      {
        text: 'SWE intern at Superpilot Labs',
      },
    ],
  },
  {
    label: 'previously',
    body: [
      {
        text: 'SWE intern at shopify, worked on mobile development for the merchant admin app',
      },
    ],
  },
  {
    label: 'selected work',
    body: [
      { text: 'built ' },
      { text: 'rebase', href: 'https://www.tryrebase.io/' },
      { text: ', an AI-native career dashboard, and ' },
      {
        text: 'mango',
        href: 'https://devpost.com/software/mango-full-body-gesture-control-for-any-game',
      },
      {
        text:
          ', a full-body game controller that won 1st place at hellohacks 2025. ' +
          'this website is another project: a hand-drawn world powered by a ' +
          'custom frame-by-frame scene system.',
      },
    ],
  },
  {
    label: 'outside work',
    body: [
      { text: 'i play piano; my favorite composer is chopin. here\'s me ' },
      {
        text: 'performing his first piano concerto',
        href: 'https://youtu.be/QSbZHTvbjR4',
      },
      {
        text:
          ' with the VAMSO orchestra. i also play valorant (peak immortal #4000) ' +
          'and listen to fujii kaze, wave to earth, and exo.',
      },
    ],
  },
];

export const TLDR_FOOTER_LINKS: readonly TldrFooterLink[] = [
  { key: 'github', label: 'github', href: 'https://github.com/minjunminji/', icon: '/github.png' },
  {
    key: 'linkedin',
    label: 'linkedin',
    href: 'https://www.linkedin.com/in/ryankim373/',
    icon: '/linkedin.png',
  },
  { key: 'email', label: 'email', href: 'mailto:ryankim373@gmail.com' },
];
