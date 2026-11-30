export interface Media {
  /** Placeholder look (hue 0-360; hue % 3 picks light / dark / tinted). Used when `src` is not set. */
  hue: number;
  src?: string;
  type?: 'image' | 'video';
}

export interface Project {
  slug: string;
  title: string;
  category: string;
  year: string;
  /** Second grey label under the category (like "Kinetic" in the reference). */
  spec: string;
  role: string;
  stack: string;
  description: string;
  media: Media[];
  /** Project page is open for visitors. While false, tiles show "In progress" and are not clickable. */
  ready?: boolean;
  /** Slug of a demo in src/demos/ that runs live inside the project hero. */
  demo?: string;
  /** Static preview used by the tiles on the home grid (a real image replaces the empty frame). */
  poster?: string;
  /** 1200x630 social preview (Open Graph). Falls back to the site default. */
  og?: string;
}

const lorem =
  'Placeholder description. Replace with a short text about the project: what it is, the idea behind it, and the tools used. It can run for several lines and is shown in uppercase.';

const m = (...hues: number[]): Media[] => hues.map((hue) => ({ hue }));

export const projects: Project[] = [
  { slug: 'isaac', title: 'Isaac', category: 'Interactive', year: '2026', spec: 'Kinetic', role: 'Creative developer', stack: 'Three.js, GSAP', description: lorem, media: m(0, 1, 2, 3, 4, 5) },
  { slug: 'radio-alice', title: 'Radio Alice', category: 'Interactive', year: '2025', spec: 'Audio', role: 'Creative developer', stack: 'WebGL, Web Audio', description: lorem, media: m(1, 2, 0, 4, 3, 5) },
  {
    slug: 'bubbles', title: 'Bubbles', category: 'WebGL', year: '2026', spec: 'Shader', role: 'Creative developer', stack: 'WebGL2, GLSL',
    description: "A study of the bubble opening from Yichen Xie's portfolio, as described on Codrops. Thin outlines blended with a smooth minimum on the GPU. Click a bubble to bounce it, double-click to pop it, drag on empty space to draw a new one.",
    media: m(2, 0, 1, 5, 4, 3), ready: true, demo: 'bubbles', poster: '/media/bubbles.svg', og: '/og/bubbles.png',
  },
  { slug: 'field-notes', title: 'Field Notes', category: 'Generative', year: '2025', spec: 'Particles', role: 'Creative developer', stack: 'Canvas, GSAP', description: lorem, media: m(3, 4, 5, 0, 1, 2) },
  { slug: 'signal', title: 'Signal', category: 'Motion', year: '2024', spec: 'Typography', role: 'Motion developer', stack: 'GSAP, SplitText', description: lorem, media: m(4, 5, 3, 1, 0, 2) },
  { slug: 'mono', title: 'Mono', category: 'Generative', year: '2024', spec: 'Type', role: 'Creative developer', stack: 'Three.js', description: lorem, media: m(5, 3, 4, 2, 1, 0) },
];

export const clothPosters: Project = {
  slug: 'cloth-posters', title: 'Cloth Posters', category: 'WebGPU', year: '2026', spec: 'Simulation', role: 'Creative developer', stack: 'Three.js, WebGPU, XPBD',
  description:
    "A study of the cloth poster carousel by Jesper Landberg, as described on Codrops. Every poster is a sheet of cloth simulated with XPBD and drawn with WebGPU. Drag or swipe sideways to pull the sheets: each one is held by its middle and drapes behind it, then smooths out again.",
  media: [{ hue: 0 }, { hue: 1 }, { hue: 2 }], ready: true, demo: 'cloth-posters', poster: '/media/cloth-posters.svg', og: '/og/cloth-posters.png',
};
projects.push(clothPosters);

export const glassGrid: Project = {
  slug: 'glass-grid', title: 'Liquid Glass Grid', category: 'WebGPU', year: '2026', spec: 'TSL Shader', role: 'Creative developer', stack: 'Three.js, WebGPU, TSL',
  description:
    "A study of the infinite liquid glass grid by Shader, as described on Codrops. Every card is a flat plane: the bevel, refraction with dispersion, reflection and rim light are faked in one TSL material, and the grid secretly lives on a sphere. Drag to explore, the cards trail behind like jelly.",
  media: [{ hue: 1 }, { hue: 2 }, { hue: 0 }], ready: true, demo: 'glass-grid', poster: '/media/glass-grid.svg', og: '/og/glass-grid.png',
};
projects.push(glassGrid);

export const unwoven: Project = {
  slug: 'unwoven', title: 'Unwoven', category: 'WebGL', year: '2026', spec: 'Shaders', role: 'Creative developer', stack: 'Three.js, GLSL',
  description:
    "A study of Unwoven by Clément Grellier, as described on Codrops. An endless strip of image cards, each made of 26 ribbons with their own vertices. In the middle of the screen they sit flush and read as a photograph; near the edges every ribbon slides out at its own speed, splays apart, flutters and bleaches into the page. Drag or scroll sideways.",
  media: [{ hue: 0 }, { hue: 2 }, { hue: 1 }], ready: true, demo: 'unwoven', poster: '/media/unwoven.svg', og: '/og/unwoven.png',
};
projects.push(unwoven);

export const lightTubes: Project = {
  slug: 'light-tubes', title: 'Lit Tubes', category: 'WebGPU', year: '2026', spec: 'TSL Tubes', role: 'Creative developer', stack: 'Three.js, WebGPU, TSL',
  description:
    "A study of the lit GPU tubes by Mathis Biabiany, as described on Codrops. The tube is never rebuilt: what is uploaded is a grid of parameters, and the curve, the cross-section frame and the normals are computed in a TSL shader on top of a normal PBR material. Drag to orbit, move the cursor to brush the strands, click for a shockwave.",
  media: [{ hue: 1 }, { hue: 0 }, { hue: 2 }], ready: true, demo: 'light-tubes', poster: '/media/light-tubes.svg', og: '/og/light-tubes.png',
};
projects.push(lightTubes);

export const xylophone: Project = {
  slug: 'xylophone', title: 'Glass Xylophone', category: 'WebGL', year: '2026', spec: 'Frosted Glass', role: 'Creative developer', stack: 'Three.js, WebGL, Web Audio',
  description:
    "A study of the endless glass xylophone by Sujen Phea, as described on Codrops. Sixty-four frosted glass bars cycle forever up a helix, laid out from a single number. Every bar owns its colour, and a small fluid simulation only decides how much of it you can see as you sweep across. Turn the sound on and sweep the bars to play them.",
  media: [{ hue: 2 }, { hue: 0 }, { hue: 1 }], ready: true, demo: 'xylophone', poster: '/media/xylophone.svg', og: '/og/xylophone.png',
};
projects.push(xylophone);

export const curveGallery: Project = {
  slug: 'curve-gallery', title: 'Curve Gallery', category: 'WebGL', year: '2026', spec: 'Camera Path', role: 'Creative developer', stack: 'Three.js, GSAP, WebGL',
  description:
    "A study of the scroll-driven 3D gallery by Codrops, built around a camera path. Five hundred pictures are scattered along a closed curve, one number moves the camera along it, and whichever picture is closest grows into focus. Scroll or drag to travel, switch between five paths, or let it drive itself.",
  media: [{ hue: 0 }, { hue: 1 }, { hue: 2 }], ready: true, demo: 'curve-gallery', poster: '/media/curve-gallery.svg', og: '/og/curve-gallery.png',
};
projects.push(curveGallery);

export const depthGallery: Project = {
  slug: 'depth-gallery', title: 'Depth Gallery', category: 'WebGL', year: '2026', spec: 'Mood Depth', role: 'Creative developer', stack: 'Three.js, GLSL, GSAP',
  description:
    "A study of the scroll-reactive depth gallery by Houmahani Kane, as described on Codrops. Photos are stacked along the Z axis and the camera walks through them. Each photo gives its own palette, the background blends from one to the next as you pass, and scroll speed becomes a signal that lifts the light and makes the planes breathe. Scroll or drag to move through.",
  media: [{ hue: 2 }, { hue: 0 }, { hue: 1 }], ready: true, demo: 'depth-gallery', poster: '/media/depth-gallery.svg', og: '/og/depth-gallery.png',
};
projects.push(depthGallery);

export const goo: Project = {
  slug: 'goo', title: 'Music Goo', category: 'WebGL', year: '2026', spec: 'Audio Reactive', role: 'Creative developer', stack: 'Three.js, Web Audio, GLSL',
  description:
    "A study of the music-reactive goo from Run Rob Run by Robert Aperios, as described on Codrops. A clear refractive shell wraps an orange core, and every vertex is rewritten each frame from a stored direction: an organic blob blended into a cube. A synthesised beat drives it, with kicks and claps pushing hard while hats only ripple the surface, and slow releases give it weight. Press Music, then morph the shape.",
  media: [{ hue: 1 }, { hue: 0 }, { hue: 2 }], ready: true, demo: 'goo', poster: '/media/goo.svg', og: '/og/goo.png',
};
projects.push(goo);

export const infiniteCanvas: Project = {
  slug: 'infinite-canvas', title: 'Infinite Canvas', category: 'WebGL', year: '2026', spec: 'Chunked Space', role: 'Creative developer', stack: 'Three.js, WebGL',
  description:
    "A study of the infinite canvas by Edoardo Lunardi, as described on Codrops. The world is cut into chunks and only the 27 around the camera exist. Each chunk lays out its pictures from a hash of its own coordinates, so it can be destroyed and rebuilt without a visible seam. Drag to pan, scroll to move forward and back, and fade handles the rest. Infinity is faked, and the cost stays flat.",
  media: [{ hue: 0 }, { hue: 2 }, { hue: 1 }], ready: true, demo: 'infinite-canvas', poster: '/media/infinite-canvas.svg', og: '/og/infinite-canvas.png',
};
projects.push(infiniteCanvas);

export const bySlug = (slug: string) => projects.find((p) => p.slug === slug)!;
export const indexOf = (slug: string) => projects.findIndex((p) => p.slug === slug) + 1;
