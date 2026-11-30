import type { DemoMeta } from '../../lib/demos';

export default {
  title: 'Lit Tubes',
  description: 'Hundreds of thin glowing tubes drawn on the GPU: the geometry is a grid of parameters, the curve, frame and normals are computed in TSL on top of a normal PBR material.',
  date: '2026-12-03',
  tags: ['webgpu', 'tsl', 'three', 'light'],
} satisfies DemoMeta;
