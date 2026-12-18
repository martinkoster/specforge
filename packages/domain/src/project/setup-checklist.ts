// SPDX-License-Identifier: Apache-2.0
// Project setup checklist (FR-122, UC-054, UF-24, ADR-017): a pure function like the next step — one rule per item,
// each item done / recommended / missing with a link to the place where it is configured.

export type SetupItemStatus = 'done' | 'recommended' | 'missing';
export type SetupItemId = 'spec_root' | 'intent' | 'skills' | 'dod' | 'checks' | 'pipeline' | 'approval_rules' | 'provider';
export type SetupItemTarget =
  { area: 'intent' } | { area: 'setup' } | { area: 'settings'; section: 'project' | 'skills' | 'pipeline' | 'rules' };

export interface SetupChecklistInput {
  /** The project's specification folder exists. */
  specRootExists: boolean;
  specRoot: string;
  intent: 'missing' | 'draft' | 'approved';
  /** Project skills in `.specforge/skills`. */
  projectSkills: number;
  /** Where the definition of done of the effective implementation skill comes from. */
  implementationDod: 'base' | 'project';
  /** Confirmation state of the declared check commands (US-124). */
  checks: 'none' | 'unconfirmed' | 'changed' | 'confirmed';
  checkCount: number;
  /** Effective approval rules (global defaults + project overrides). */
  approvalRules: number;
  aiAvailable: boolean;
  /** US-174 AC-4: the project pipeline — `source` file or the built-in pipeline without a file. */
  pipeline: { source: 'file' | 'default' | 'classic'; valid: boolean; issues: number; template: 'default' | 'classic' | 'custom' };
}

export interface SetupItem {
  id: SetupItemId;
  label: string;
  status: SetupItemStatus;
  detail: string;
  /** Label of the link to the setting. */
  action: string;
  target: SetupItemTarget;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function setupChecklist(i: SetupChecklistInput): SetupItem[] {
  const skills: SetupItemTarget = { area: 'settings', section: 'skills' };
  return [
    {
      id: 'spec_root',
      label: 'Specification folder',
      status: i.specRootExists ? 'done' : 'missing',
      detail: i.specRootExists ? `${i.specRoot}/` : `${i.specRoot}/ does not exist`,
      action: 'Project settings',
      target: { area: 'settings', section: 'project' },
    },
    {
      id: 'intent',
      label: 'Intent',
      status: i.intent === 'approved' ? 'done' : i.intent === 'draft' ? 'recommended' : 'missing',
      detail: i.intent === 'approved' ? 'Approved' : i.intent === 'draft' ? 'Draft — approve it' : 'Not written yet',
      action: i.intent === 'missing' ? 'Write or develop with AI' : 'Open',
      target: { area: 'intent' },
    },
    {
      id: 'skills',
      label: 'Skills',
      status: i.projectSkills > 0 ? 'done' : 'recommended',
      detail: i.projectSkills > 0 ? plural(i.projectSkills, 'project skill', 'project skills') : 'Using base skills',
      action: i.projectSkills > 0 ? 'Open' : 'Customize',
      target: skills,
    },
    {
      id: 'dod',
      label: 'Definition of done',
      status: i.implementationDod === 'project' ? 'done' : 'recommended',
      detail: i.implementationDod === 'project' ? 'Defined in the implementation skill' : 'Base items only',
      action: i.implementationDod === 'project' ? 'Open' : 'Define',
      target: skills,
    },
    {
      id: 'checks',
      label: 'Check commands',
      status: i.checks === 'confirmed' ? 'done' : i.checks === 'none' ? 'recommended' : 'missing',
      detail:
        i.checks === 'confirmed'
          ? `${i.checkCount} confirmed`
          : i.checks === 'unconfirmed'
            ? `${i.checkCount} awaiting confirmation`
            : i.checks === 'changed'
              ? `${i.checkCount} changed since confirmed`
              : 'None declared',
      action: i.checks === 'none' ? 'Define' : i.checks === 'confirmed' ? 'Open' : 'Review',
      target: skills,
    },
    pipelineItem(i.pipeline),
    {
      id: 'approval_rules',
      label: 'Approval rules',
      status: i.approvalRules > 0 ? 'done' : 'recommended',
      detail: i.approvalRules > 0 ? plural(i.approvalRules, 'rule', 'rules') : 'Every request asks you',
      action: i.approvalRules > 0 ? 'Open' : 'Add rules',
      target: { area: 'settings', section: 'rules' },
    },
    {
      id: 'provider',
      label: 'AI provider',
      status: i.aiAvailable ? 'done' : 'missing',
      detail: i.aiAvailable ? 'Ready' : 'AI functions are disabled',
      action: i.aiAvailable ? 'Open' : 'Set up',
      target: { area: 'setup' },
    },
  ];
}

const TEMPLATE_NAMES = { default: 'Design / Build / Test', classic: 'Classic (In Progress)', custom: 'Custom pipeline' } as const;

/** US-174 AC-4: done when valid; a new project on the built-in Default pipeline is recommended to review it once. */
function pipelineItem(p: SetupChecklistInput['pipeline']): SetupItem {
  const target: SetupItemTarget = { area: 'settings', section: 'pipeline' };
  if (!p.valid) {
    return {
      id: 'pipeline',
      label: 'Pipeline',
      status: 'missing',
      detail: `${plural(p.issues, 'problem', 'problems')} — new stage starts are blocked`,
      action: 'Fix',
      target,
    };
  }
  if (p.source === 'default') {
    return {
      id: 'pipeline',
      label: 'Pipeline',
      status: 'recommended',
      detail: `${TEMPLATE_NAMES.default} (built in) — review it once`,
      action: 'Review',
      target,
    };
  }
  return { id: 'pipeline', label: 'Pipeline', status: 'done', detail: TEMPLATE_NAMES[p.template], action: 'Open', target };
}
