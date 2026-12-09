import type { SceneCode } from './labels.js';

/** Icons that feature cards may use (Lucide names, ISC licence). Copied into the renderer at build time. */
export const ICON_NAMES = [
  'accessibility', 'activity', 'award', 'badge-check', 'battery', 'bell', 'bell-ring', 'binary', 'blocks', 'bluetooth',
  'book-open', 'bot', 'box', 'braces', 'brain', 'briefcase', 'brush', 'building', 'calendar', 'camera', 'car',
  'chart-bar', 'chart-line', 'circle-check', 'clock', 'cloud', 'code', 'cog', 'coins', 'compass', 'container', 'cpu',
  'credit-card', 'database', 'download', 'eye', 'feather', 'file-text', 'filter', 'fingerprint', 'flag', 'folder',
  'gamepad-2', 'gauge', 'gift', 'git-branch', 'globe', 'graduation-cap', 'hand-heart', 'headphones', 'heart',
  'heart-pulse', 'house', 'image', 'infinity', 'key-round', 'landmark', 'languages', 'laptop', 'layers',
  'layout-dashboard', 'leaf', 'link', 'list-checks', 'lock', 'mail', 'map-pin', 'message-circle', 'mic', 'monitor',
  'moon', 'music', 'navigation', 'network', 'package', 'palette', 'pen-tool', 'plane', 'play', 'plug', 'puzzle',
  'qr-code', 'radio', 'receipt', 'refresh-cw', 'rocket', 'scan', 'search', 'send', 'server', 'settings', 'share-2',
  'shield', 'shopping-bag', 'shopping-cart', 'sliders-horizontal', 'smartphone', 'smile', 'sparkles',
  'square-terminal', 'star', 'store', 'sun', 'tag', 'target', 'terminal', 'thumbs-up', 'timer', 'truck', 'tv',
  'type', 'umbrella', 'upload', 'user', 'users', 'utensils', 'video', 'wallet', 'wand-sparkles', 'watch', 'wifi',
  'workflow', 'wrench', 'zap',
] as const;
export type IconName = (typeof ICON_NAMES)[number];

export type SceneField = 'screenshots' | 'logo' | 'code' | 'flow' | 'numbers' | 'chat' | 'techStack' | 'images';

export interface SceneInfo {
  code: SceneCode;
  name: string;
  elements: string;
  /** What the scene needs to show its full version. */
  needs: SceneField[];
  needsText: string;
  /** What happens when the input is missing. Never an invented screen or invented text. */
  fallback: string;
}

export const SCENES: Record<SceneCode, SceneInfo> = {
  S1: { code: 'S1', name: 'Laptop / browser', elements: '3D laptop, screenshot on screen, page scroll', needs: ['screenshots'], needsText: 'wide screenshots', fallback: 'feature cards on the laptop screen (no fake UI)' },
  S2: { code: 'S2', name: 'Phones', elements: '1–3 phones rotating, screens swiping', needs: ['screenshots'], needsText: 'tall screenshots', fallback: 'S16 logo reveal + feature cards' },
  S3: { code: 'S3', name: 'Monitor / desktop', elements: '3D monitor, app window opens', needs: ['screenshots'], needsText: 'wide screenshots', fallback: 'feature cards on the monitor screen' },
  S4: { code: 'S4', name: 'Watch / TV / car', elements: 'the device in 3D with the screen', needs: ['screenshots'], needsText: 'a screenshot', fallback: 'S16 logo reveal' },
  S5: { code: 'S5', name: 'Terminal', elements: '3D terminal, commands typed, output appears', needs: ['code'], needsText: 'real commands (content.code)', fallback: 'terminal shows the project name and the feature texts as output lines' },
  S6: { code: 'S6', name: 'Code windows', elements: 'floating editor windows with code, syntax colours', needs: ['code'], needsText: 'a real code snippet (content.code)', fallback: 'editor windows show the feature texts as comments' },
  S7: { code: 'S7', name: 'Flow', elements: 'input → process → output boxes, particles along arrows', needs: ['flow'], needsText: 'flow steps (content.flow)', fallback: 'the feature texts become the boxes' },
  S8: { code: 'S8', name: 'Architecture blocks', elements: '3D blocks connecting', needs: ['techStack'], needsText: 'component names (content.flow or content.techStack)', fallback: 'blocks named from the feature texts' },
  S9: { code: 'S9', name: 'Charts', elements: '3D bars rising', needs: ['numbers'], needsText: 'real numbers (content.numbers)', fallback: 'shape-only bars with no numbers' },
  S10: { code: 'S10', name: 'Gallery', elements: 'framed images in 3D space, camera flies past', needs: ['images'], needsText: '1+ images (screenshots or the input image)', fallback: 'S16 logo reveal' },
  S11: { code: 'S11', name: 'Plugin snap-in', elements: 'host app window with the plugin panel sliding in', needs: ['screenshots'], needsText: 'a screenshot of the plugin', fallback: 'empty host window outline + feature cards in the panel' },
  S12: { code: 'S12', name: 'Chat bubbles', elements: '3D chat bubbles appearing, typing dots', needs: ['chat'], needsText: 'a real example conversation (content.chat)', fallback: 'feature texts as bubbles' },
  S13: { code: 'S13', name: 'Object turntable', elements: 'object on a rotating pedestal', needs: ['images'], needsText: 'a product photo or render', fallback: 'logo or name on a rotating card' },
  S14: { code: 'S14', name: 'Game / world fly-through', elements: 'screenshots as layered 3D planes, fast camera', needs: ['screenshots'], needsText: 'game screenshots', fallback: 'S16 logo reveal + title' },
  S15: { code: 'S15', name: 'Book / pages', elements: 'a book opens, pages turn', needs: [], needsText: 'doc titles (feature texts are used as page headings)', fallback: 'S16 logo reveal' },
  S16: { code: 'S16', name: 'Logo reveal', elements: 'logo assembles from pieces, light sweep', needs: ['logo'], needsText: 'a logo (or the project name)', fallback: 'the name as 3D-looking text' },
};
