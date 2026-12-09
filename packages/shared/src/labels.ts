// The 4 labels the agent assigns to every project. Source of truth for docs/PROJECT-TYPES.md.

export const SCENE_CODES = [
  'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8',
  'S9', 'S10', 'S11', 'S12', 'S13', 'S14', 'S15', 'S16',
] as const;
export type SceneCode = (typeof SCENE_CODES)[number];

export interface ProjectType {
  id: string;
  name: string;
  group: number;
  /** The scene used by default. */
  scene: SceneCode;
  /** Other scenes that also fit; the agent may pick one of these without asking. */
  alsoFits: SceneCode[];
}

const t = (id: string, name: string, group: number, scene: SceneCode, alsoFits: SceneCode[] = []): ProjectType =>
  ({ id, name, group, scene, alsoFits });

export const TYPE_GROUPS: Record<number, string> = {
  1: 'Web', 2: 'Mobile and devices', 3: 'Desktop and system', 4: 'Extensions, plugins and bots',
  5: 'Backend and APIs', 6: 'Developer tools', 7: 'AI and data', 8: 'Games and creative',
  9: 'Hardware and embedded', 10: 'Blockchain and Web3', 11: 'Infrastructure and security',
  12: 'Image-only inputs', 13: 'Documents and knowledge',
};

export const PROJECT_TYPES: ProjectType[] = [
  t('1', 'Web app / SaaS', 1, 'S1', ['S3']),
  t('2', 'E-commerce store', 1, 'S1', ['S2']),
  t('3', 'Landing page', 1, 'S1'),
  t('4', 'Portfolio / personal site', 1, 'S1', ['S10']),
  t('5', 'Blog / docs site', 1, 'S15', ['S1']),
  t('6', 'Admin panel / internal tool', 1, 'S1', ['S3']),
  t('7', 'Social / chat / community app', 1, 'S1', ['S12', 'S2']),
  t('8', 'Marketplace / booking app', 1, 'S1', ['S2']),
  t('9', 'CMS / WordPress theme', 1, 'S1'),
  t('10', 'PWA', 1, 'S1', ['S2']),
  t('11', 'Native mobile app', 2, 'S2'),
  t('12', 'Cross-platform app', 2, 'S2'),
  t('13', 'Wearable app', 2, 'S4', ['S2']),
  t('14', 'TV app', 2, 'S4'),
  t('15', 'Car app', 2, 'S4'),
  t('16', 'Desktop app', 3, 'S3', ['S1']),
  t('17', 'System utility / tray app', 3, 'S3'),
  t('18', 'Scripts / automation', 3, 'S5'),
  t('19', 'Dotfiles / config setup', 3, 'S5', ['S6']),
  t('20', 'OS / kernel / driver', 3, 'S8', ['S5']),
  t('21', 'Browser extension', 4, 'S11'),
  t('22', 'Code editor extension', 4, 'S11', ['S6']),
  t('23', 'AI agent plugin / skill', 4, 'S11', ['S12', 'S5']),
  t('24', 'MCP server', 4, 'S7', ['S11', 'S5']),
  t('25', 'App plugin', 4, 'S11'),
  t('26', 'Chat bot', 4, 'S12'),
  t('27', 'Game mod', 4, 'S14'),
  t('28', 'Automation workflow', 4, 'S7'),
  t('29', 'REST API', 5, 'S7', ['S5', 'S8']),
  t('30', 'GraphQL API', 5, 'S7', ['S6']),
  t('31', 'Microservices', 5, 'S8', ['S7']),
  t('32', 'Realtime server', 5, 'S7'),
  t('33', 'Auth / payment service', 5, 'S7'),
  t('34', 'Database / storage engine', 5, 'S8', ['S5']),
  t('35', 'Message queue / event system', 5, 'S7', ['S8']),
  t('36', 'Library / package', 6, 'S6', ['S5']),
  t('37', 'SDK', 6, 'S6'),
  t('38', 'Framework', 6, 'S6', ['S8']),
  t('39', 'CLI tool', 6, 'S5'),
  t('40', 'Build or test tool', 6, 'S5'),
  t('41', 'Programming language / compiler', 6, 'S6', ['S5']),
  t('42', 'Template / starter kit', 6, 'S6', ['S1']),
  t('43', 'UI component library', 6, 'S10', ['S6', 'S1']),
  t('44', 'LLM app / chatbot', 7, 'S12', ['S1']),
  t('45', 'AI agent', 7, 'S7', ['S12', 'S5']),
  t('46', 'RAG / search app', 7, 'S7', ['S12']),
  t('47', 'ML model / training', 7, 'S7', ['S9']),
  t('48', 'Computer vision', 7, 'S7', ['S10']),
  t('49', 'Data pipeline / ETL', 7, 'S7', ['S8']),
  t('50', 'Data analysis / dashboard', 7, 'S9', ['S1']),
  t('51', 'Scraper / crawler', 7, 'S7', ['S5']),
  t('52', '2D game', 8, 'S14'),
  t('53', '3D game', 8, 'S14'),
  t('54', 'VR / AR / XR', 8, 'S14'),
  t('55', 'Generative art / shaders', 8, 'S10'),
  t('56', 'Music / audio app', 8, 'S13', ['S1', 'S2']),
  t('57', 'Video / animation project', 8, 'S14', ['S10']),
  t('58', 'Interactive story / quiz', 8, 'S1', ['S2']),
  t('59', 'IoT device', 9, 'S13', ['S7']),
  t('60', 'Embedded firmware', 9, 'S13', ['S5']),
  t('61', 'Robotics', 9, 'S13'),
  t('62', 'Drone', 9, 'S13'),
  t('63', '3D print / CAD', 9, 'S13'),
  t('64', 'Smart contract', 10, 'S8', ['S6']),
  t('65', 'dApp', 10, 'S1', ['S8']),
  t('66', 'NFT / token project', 10, 'S10'),
  t('67', 'Cloud infrastructure', 11, 'S8'),
  t('68', 'Containers / Kubernetes', 11, 'S8', ['S5']),
  t('69', 'CI/CD pipeline', 11, 'S7'),
  t('70', 'Security tool', 11, 'S5'),
  t('A', 'App screenshot', 12, 'S1', ['S2', 'S3']),
  t('B', 'UI/UX design', 12, 'S10', ['S2', 'S1']),
  t('C', 'Logo / branding', 12, 'S16'),
  t('D', 'Illustration / artwork', 12, 'S10'),
  t('E', 'Product render', 12, 'S13'),
  t('F', 'Product photo', 12, 'S13'),
  t('G', 'Poster / flyer', 12, 'S10'),
  t('H', 'Diagram / architecture', 12, 'S8', ['S10']),
  t('I', 'Docs / handbook', 13, 'S15'),
  t('J', 'Ebook / course', 13, 'S15'),
  t('K', 'Research paper', 13, 'S15', ['S9']),
  t('L', 'Tutorial / learning repo', 13, 'S6', ['S15']),
];

export const TYPE_IDS = PROJECT_TYPES.map((p) => p.id);
export const typeById = (id: string): ProjectType | undefined => PROJECT_TYPES.find((p) => p.id === id);

export const PURPOSES = ['launch', 'update', 'portfolio', 'client', 'open-source', 'tutorial'] as const;
export type Purpose = (typeof PURPOSES)[number];

export const PURPOSE_INFO: Record<Purpose, { name: string; captionStyle: string; ctaPresets: string[] }> = {
  launch: { name: 'Launch', captionStyle: 'exciting, "Introducing…"', ctaPresets: ['Try it', 'Try it now', 'Get started', 'Learn more'] },
  update: { name: 'Update / release', captionStyle: '"What\'s new in…"', ctaPresets: ['Update now', 'See what\'s new', 'Learn more'] },
  portfolio: { name: 'Portfolio', captionStyle: '"I built…" + skills used', ctaPresets: ['Open to work', 'DM me', 'See the code', 'Learn more'] },
  client: { name: 'Client work', captionStyle: 'case study: problem → solution', ctaPresets: ['Need one? Contact me', 'Get in touch', 'Learn more'] },
  'open-source': { name: 'Open source', captionStyle: 'community tone', ctaPresets: ['Star it on GitHub', 'Star on GitHub', 'Contribute', 'See the code'] },
  tutorial: { name: 'Learning / tutorial', captionStyle: '"Here\'s how X works"', ctaPresets: ['Follow for more', 'Read the guide', 'Learn more'] },
};

/** CTA texts that make no claim about the project, so they need no source. */
export const CTA_PRESETS: string[] = [...new Set(Object.values(PURPOSE_INFO).flatMap((p) => p.ctaPresets))];

export const INDUSTRIES = [
  'education', 'health', 'finance', 'ecommerce', 'social', 'productivity', 'entertainment', 'travel',
  'food', 'real-estate', 'sports', 'government', 'non-profit', 'developer-tools', 'gaming', 'other',
] as const;
export type Industry = (typeof INDUSTRIES)[number];

export const MOODS = ['energetic', 'calm', 'techy'] as const;
export type Mood = (typeof MOODS)[number];

export interface IndustryInfo { name: string; primary: string; accent: string; icons: string[]; mood: Mood }

export const INDUSTRY_INFO: Record<Industry, IndustryInfo> = {
  education: { name: 'Education', primary: '#2563EB', accent: '#FACC15', icons: ['book-open', 'graduation-cap'], mood: 'calm' },
  health: { name: 'Health', primary: '#0FA3A3', accent: '#7BD389', icons: ['heart-pulse', 'activity'], mood: 'calm' },
  finance: { name: 'Finance / fintech', primary: '#1E3A8A', accent: '#D4A72C', icons: ['chart-line', 'coins'], mood: 'calm' },
  ecommerce: { name: 'E-commerce', primary: '#F97316', accent: '#8B5CF6', icons: ['shopping-cart', 'shopping-bag'], mood: 'energetic' },
  social: { name: 'Social', primary: '#EC4899', accent: '#3B82F6', icons: ['message-circle', 'users'], mood: 'energetic' },
  productivity: { name: 'Productivity', primary: '#4F46E5', accent: '#5EEAD4', icons: ['circle-check', 'calendar'], mood: 'calm' },
  entertainment: { name: 'Entertainment', primary: '#DC2626', accent: '#A855F7', icons: ['play', 'star'], mood: 'energetic' },
  travel: { name: 'Travel', primary: '#0EA5E9', accent: '#E8C99B', icons: ['plane', 'map-pin'], mood: 'calm' },
  food: { name: 'Food', primary: '#E4572E', accent: '#F3E9D2', icons: ['utensils', 'leaf'], mood: 'calm' },
  'real-estate': { name: 'Real estate', primary: '#1F5E3B', accent: '#D9C7A7', icons: ['house', 'key-round'], mood: 'calm' },
  sports: { name: 'Sports / fitness', primary: '#84CC16', accent: '#111111', icons: ['zap', 'timer'], mood: 'energetic' },
  government: { name: 'Government', primary: '#1E3A8A', accent: '#FFFFFF', icons: ['landmark', 'shield'], mood: 'calm' },
  'non-profit': { name: 'Non-profit', primary: '#F28C28', accent: '#0FA3A3', icons: ['hand-heart', 'heart'], mood: 'calm' },
  'developer-tools': { name: 'Developer tools', primary: '#2B2F36', accent: '#2F80FF', icons: ['code', 'terminal'], mood: 'techy' },
  gaming: { name: 'Gaming', primary: '#9D4EDD', accent: '#22D3EE', icons: ['gamepad-2', 'trophy'], mood: 'energetic' },
  other: { name: 'Other', primary: '#3B82F6', accent: '#94A3B8', icons: ['sparkles'], mood: 'calm' },
};

export const AUDIENCES = ['recruiters', 'customers', 'developers', 'investors', 'public'] as const;
export type Audience = (typeof AUDIENCES)[number];

export const AUDIENCE_INFO: Record<Audience, { name: string; tone: string; focus: string }> = {
  recruiters: { name: 'Recruiters', tone: 'professional, confident', focus: 'skills, tech stack, impact' },
  customers: { name: 'Customers / end users', tone: 'friendly, simple, no jargon', focus: 'benefits, ease of use' },
  developers: { name: 'Developers', tone: 'technical, direct', focus: 'how it works, install command, performance' },
  investors: { name: 'Investors', tone: 'bold, concise', focus: 'problem, traction, vision' },
  public: { name: 'General public', tone: 'fun, short', focus: 'the "wow" moment' },
};
