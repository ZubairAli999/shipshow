// ShipShow MCP server (stdio). Tools: scan_project, view_images, capture_screenshots, list_scenes, validate_storyboard,
// render, save_captions, setup. Started by the agent plugin; never makes network calls except setup.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import {
  type Content, handleCapture, handleListScenes, handleRender, handleSaveCaptions, handleScan, handleSetup, handleValidate, handleViewImages,
} from './handlers.js';

export const VERSION = '0.1.0';

function toResult(items: Content[]): CallToolResult {
  return {
    content: items.map((c) => (c.kind === 'image'
      ? { type: 'image' as const, data: c.data, mimeType: c.mimeType }
      : { type: 'text' as const, text: c.text })),
    isError: items.length > 0 && items.every((c) => c.kind === 'text' && c.isError),
  };
}

export function createServer(): McpServer {
  const server = new McpServer({ name: 'shipshow', version: VERSION }, {
    instructions: 'ShipShow turns a project folder or an image into 3D social media videos, rendered locally. Follow the ShipShow skill: scan_project → view_images → list_scenes → write a storyboard (every fact needs a source) → validate_storyboard → render → save_captions.',
  });

  server.registerTool('scan_project', {
    title: 'Scan a project safely',
    description: 'Collect safe signals from a project folder and/or an image: folder tree, manifests (package.json summary etc.), README with line numbers, README code blocks, docs headings, candidate screenshots and logos with sizes, brand colours with their source lines, licence, git facts, and release facts for a "what\'s new" video (newest changelog section with line numbers, latest/previous tag, commit subjects with short hashes). Secret files (.env, keys, credentials…) are never opened. Read-only.',
    inputSchema: {
      path: z.string().optional().describe('Project folder (absolute or relative to the working directory).'),
      image: z.string().optional().describe('An input image. With only an image, nothing else in its folder is read.'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async (args) => toResult(handleScan(args)));

  server.registerTool('view_images', {
    title: 'Look at images',
    description: 'Return images from the project so you can look at them (to pick screenshots and the logo, and to check them for visible secrets or personal data before use). Paths are relative to root. Up to 8 per call; large images are downscaled.',
    inputSchema: {
      root: z.string().describe('The project folder (scan_project result "root").'),
      paths: z.array(z.string()).min(1).max(8).describe('Image paths relative to root.'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async (args) => toResult(handleViewImages(args)));

  server.registerTool('capture_screenshots', {
    title: 'Take real screenshots of the running app',
    description: 'Open the user\'s web app running on this computer (localhost only) and save real screenshots of its pages into <root>/shipshow-output/screenshots/. Only visits pages: no clicks, typing or logins. Requests to the internet are blocked unless allowExternal is true (ask the user first). Use when a web app has no good screenshots. The app must already be running; never start it without the user\'s permission.',
    inputSchema: {
      root: z.string().describe('The project folder (scan_project result "root").'),
      url: z.string().describe('Where the app runs, e.g. http://localhost:3000.'),
      paths: z.array(z.string()).max(6).optional().describe('Pages to capture, e.g. ["/", "/recipes"]. Leave out to capture the start page and up to 5 pages it links to.'),
      devices: z.array(z.enum(['desktop', 'mobile'])).max(2).optional().describe('desktop (1440×900, for laptop/monitor scenes) and/or mobile (390×844 at 3×, for phone scenes). Default: desktop.'),
      allowExternal: z.boolean().optional().describe('Let pages load files from the internet (fonts, CDN). Only after the user agreed.'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  }, async (args, extra) => {
    const token = extra._meta?.progressToken;
    let step = 0;
    const progress = token === undefined ? undefined : (message: string) => {
      step++;
      void extra.sendNotification({ method: 'notifications/progress', params: { progressToken: token, progress: step, message } }).catch(() => undefined);
    };
    return toResult(await handleCapture(args, progress));
  });

  server.registerTool('list_scenes', {
    title: 'List scenes and labels',
    description: 'The 16 scenes (what each needs, its fallback), the 82 project types with their scene, the purposes (with CTA texts that need no source), industries, audiences, moods, icon names and text length limits.',
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async () => toResult(handleListScenes()));

  const storyboard = z.record(z.string(), z.unknown()).describe('The storyboard object (docs/STORYBOARD.md).');

  server.registerTool('validate_storyboard', {
    title: 'Validate a storyboard',
    description: 'Check a storyboard before rendering: schema and length limits, file paths (inside the project, images only, not private), scene fits the type, every fact has a source. Returns ok, errors and warnings (fallbacks used, colour adjustments).',
    inputSchema: { storyboard },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async (args) => toResult(handleValidate(args)));

  server.registerTool('render', {
    title: 'Render the videos and image',
    description: 'Render a valid storyboard on this computer: post video, 1–2 reels, the image and (with outputs.carousel) the LinkedIn carousel (carousel-linkedin.pdf + carousel/slide-NN.png), into a new folder <project>/shipshow-output/<name>-<date>[-vN]/ (image-only input: ~/ShipShow/). Takes about 1–3 minutes. Returns the output folder and files.',
    inputSchema: { storyboard },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (args, extra) => {
    const token = extra._meta?.progressToken;
    let step = 0;
    const progress = token === undefined ? undefined : (message: string) => {
      step++;
      void extra.sendNotification({ method: 'notifications/progress', params: { progressToken: token, progress: step, message } }).catch(() => undefined);
    };
    return toResult(await handleRender(args, progress));
  });

  server.registerTool('save_captions', {
    title: 'Save captions.md',
    description: 'Write captions.md (one section per platform) into the output folder returned by render.',
    inputSchema: {
      outputDir: z.string().describe('The outputDir returned by render.'),
      markdown: z.string().describe('The full captions.md content.'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  }, async (args) => toResult(handleSaveCaptions(args)));

  server.registerTool('setup', {
    title: 'One-time renderer setup',
    description: 'Check whether Chrome and FFmpeg are available. With confirm: true, download whatever is missing into ~/.shipshow (the only network use in ShipShow). Always ask the user before confirm: true, and say what will be downloaded and how big it is. The voiceover component is optional: it is only included with voice: true.',
    inputSchema: {
      confirm: z.boolean().optional().describe('true = download now (only after the user agreed).'),
      voice: z.boolean().optional().describe('true = also check/download the optional voiceover component (only after the user agreed to a voiceover and its download).'),
    },
    annotations: { readOnlyHint: false, openWorldHint: true },
  }, async (args) => toResult(await handleSetup(args)));

  return server;
}

export async function main(): Promise<void> {
  const server = createServer();
  await server.connect(new StdioServerTransport());
}
