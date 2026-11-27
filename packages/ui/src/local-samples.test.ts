import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { generatedCases, specCases } from './cases';
import { parseSpec } from './spec';
import { validate } from './validate';

/**
 * Passe en revue les specs déposés dans samples/local/ (ignoré par git, jamais distribué).
 * Ces specs tiers servent seulement à vérifier que l'outil tient sur des documents réels.
 * Sans fichier, le test est ignoré.
 */
const dir = path.resolve(__dirname, '../../../samples/local');
const files = existsSync(dir) ? readdirSync(dir).filter((f) => /\.(json|ya?ml)$/i.test(f)) : [];

describe.skipIf(files.length === 0)('specs locaux (samples/local)', () => {
  for (const f of files) {
    describe(f, () => {
      const spec = parseSpec(readFileSync(path.join(dir, f), 'utf8'));

      it('se charge et expose des opérations', () => {
        expect(spec.operations.length).toBeGreaterThan(0);
      });
      it('génère des cas valides pour chaque opération (aucune exception)', () => {
        for (const op of spec.operations) {
          const cases = [...specCases(op), ...generatedCases(op)];
          for (const c of cases.filter((x) => x.source === 'generated' && !/manquant|hors liste|invalide/.test(x.name))) {
            if (op.body?.schema && c.body !== undefined) {
              const issues = validate(op.body.schema, c.body).filter((i) => !/motif/.test(i.message));
              expect(issues, `${op.id} · ${c.name}`).toEqual([]);
            }
          }
        }
      });
    });
  }
});
