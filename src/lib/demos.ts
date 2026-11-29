export interface DemoMeta {
  title: string;
  description?: string;
  date: string; // YYYY-MM-DD
  tags?: string[];
}

/** A demo module default-exports mount(); it returns a dispose function. */
export type DemoMount = (container: HTMLElement) => (() => void) | void;

const metas = import.meta.glob<{ default: DemoMeta }>('../demos/*/meta.ts', { eager: true });

export const demos = Object.entries(metas)
  .map(([path, mod]) => ({
    slug: path.split('/').slice(-2, -1)[0],
    ...mod.default,
  }))
  .sort((a, b) => b.date.localeCompare(a.date));
