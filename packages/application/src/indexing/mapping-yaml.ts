// SPDX-License-Identifier: Apache-2.0
// `.specforge/mapping.yaml` text (US-177, D43, data model §1.9): YAML ↔ the domain specification mapping. Syntax
// problems are issues; the mapping rules are checked by `mappingFromDocument`.
import { mappingFromDocument, mappingToDocument, type MappingIssue, type SpecMapping } from '@specforge/domain';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';

export const MAPPING_PATH = '.specforge/mapping.yaml';

export function parseMappingYaml(text: string): { mapping: SpecMapping | null; issues: MappingIssue[] } {
  let doc: unknown;
  try {
    doc = parseYaml(text);
  } catch (e) {
    const detail = e instanceof Error ? e.message.split('\n')[0] : String(e);
    return { mapping: null, issues: [{ path: '', message: `The mapping file is not valid YAML: ${detail}` }] };
  }
  return mappingFromDocument(doc);
}

export function serializeMappingYaml(mapping: SpecMapping): string {
  return stringifyYaml(mappingToDocument(mapping), { lineWidth: 0 });
}
