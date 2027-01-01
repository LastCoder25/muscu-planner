// 🔁 Le récap d'une série doit exister quel que soit l'onglet : c'est depuis les Donjons et les
// Boss qu'on lance, et un récap rangé dans l'onglet Héros ne s'y affichait jamais.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parse } from 'vue/compiler-sfc';

type Node = {
  type: number;
  tag?: string;
  props?: { type: number; name: string; exp?: { content: string } }[];
  children?: Node[];
};

describe('récap des séries', () => {
  it('n’est sous aucune condition d’onglet', () => {
    const src = readFileSync(new URL('../src/pages/AventurePage.vue', import.meta.url), 'utf8');
    const found: string[][] = [];
    const walk = (n: Node, conds: string[]) => {
      const c = n.props?.find((p) => p.type === 7 && /^(if|else-if|show)$/.test(p.name));
      const here = c ? [...conds, c.exp?.content ?? ''] : conds;
      if (n.tag === 'BatchRunReport') found.push(here);
      for (const child of n.children ?? []) walk(child, here);
    };
    walk(parse(src).descriptor.template!.ast as unknown as Node, []);
    expect(found).toHaveLength(1);
    expect(found[0]!.filter((c) => /\btab\b|persoSub|exploreSub|shownMap/.test(c))).toEqual([]);
  });
});
