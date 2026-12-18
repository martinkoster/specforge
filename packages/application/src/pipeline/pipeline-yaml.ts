// SPDX-License-Identifier: Apache-2.0
// `.specforge/pipeline.yaml` text (US-163 AC-3, data model §1.8): YAML ↔ the domain pipeline document. Structural and
// syntax problems are issues; the pipeline rules are checked by `validatePipeline`.
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { pipelineFromDocument, pipelineToDocument, type Pipeline, type PipelineIssue } from '@specforge/domain';

export function parsePipelineYaml(text: string): { pipeline: Pipeline | null; issues: PipelineIssue[] } {
  let doc: unknown;
  try {
    doc = parseYaml(text);
  } catch (e) {
    const detail = e instanceof Error ? e.message.split('\n')[0] : String(e);
    return { pipeline: null, issues: [{ path: '', message: `The pipeline file is not valid YAML: ${detail}` }] };
  }
  return pipelineFromDocument(doc);
}

export function serializePipelineYaml(pipeline: Pipeline): string {
  return stringifyYaml(pipelineToDocument(pipeline), { lineWidth: 0 });
}
