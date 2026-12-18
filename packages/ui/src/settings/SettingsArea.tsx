// SPDX-License-Identifier: Apache-2.0
// Settings area (UF-08): agent defaults, project overrides, execution defaults and effective approval rules
// (US-014 AC-3, US-015); environment status with re-run health check and setup wizard (US-110); project skills (US-119);
// the project pipeline editor (US-173).
import { PageHeader } from '../components/index.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import type { CoreSession } from '../core/core-session.js';
import { AgentSettingsForm } from './AgentSettingsForm.js';
import { AppearanceSettings, type ThemeBridge } from './AppearanceSettings.js';
import { EffectiveRules, type EffectiveRuleRow } from './EffectiveRules.js';
import { EnvironmentStatus, type SetupStepTarget } from './EnvironmentStatus.js';
import { ExecDefaultsForm } from './ExecDefaultsForm.js';
import { ProjectSettingsForm, type ProjectSettingsView } from './ProjectSettingsForm.js';
import { PipelineEditor } from './PipelineEditor.js';
import { MappingEditor } from './MappingEditor.js';
import { SkillsSettings, type SkillsSettingsProps } from './SkillsSettings.js';
import { useSpecLayout } from '../specs/spec-layout-context.js';

type SettingsData = QueryOutput<'settings.get'>;

export interface SettingsAreaProps {
  session: CoreSession;
  projectId: string | null;
  /** Opens the setup wizard again (UF-08), optionally at a step (US-110). */
  onOpenSetup?(step?: SetupStepTarget): void;
  /** Colour theme preference (US-077); absent outside Electron. */
  theme?: ThemeBridge;
  /** US-132: open at this section (e.g. `skills`, `rules`) — from a setup checklist link. */
  initialSection?: string | null;
  onSectionShown?(): void;
  /** US-174 AC-3: a story named in a pipeline refusal. */
  onOpenStory?(storyId: string): void;
}

/** In-page navigation of the settings sections (US-076 AC-4). */
export function SettingsNav({ sections, onSelect }: { sections: readonly { id: string; label: string }[]; onSelect(id: string): void }) {
  return (
    <nav aria-label="Settings sections" className="settings-nav">
      {sections.map((s) => (
        <button key={s.id} type="button" className="settings-nav-item" onClick={() => onSelect(s.id)}>
          {s.label}
        </button>
      ))}
    </nav>
  );
}

const scrollToSection = (id: string): void => document.getElementById(`settings-${id}`)?.scrollIntoView?.({ block: 'start' });

export function SettingsArea({
  session,
  projectId,
  onOpenSetup,
  theme,
  initialSection = null,
  onSectionShown,
  onOpenStory,
}: SettingsAreaProps) {
  const layout = useSpecLayout();
  const [data, setData] = useState<SettingsData | undefined>();
  const [rules, setRules] = useState<EffectiveRuleRow[]>([]);
  const [project, setProject] = useState<ProjectSettingsView | undefined>();
  const [error, setError] = useState<string | undefined>();
  /** US-173: *Open skill* in the pipeline editor opens it in the Skills section. */
  const [openSkill, setOpenSkill] = useState<SkillsSettingsProps['openRequest']>(null);

  // Overlapping reloads (e.g. two quick saves) may finish out of order; only the latest one is applied.
  const latest = useRef(0);
  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const nextData = await session.client().query('settings.get', { projectId });
      const nextRules = projectId ? await session.client().query('rules.effective', { projectId }) : [];
      if (request !== latest.current) return;
      setData(nextData);
      setRules(nextRules);
      setError(undefined);
    } catch (e) {
      if (request === latest.current) setError(e instanceof Error ? e.message : String(e));
    }
  }, [session, projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Project settings load independently, so a failure there does not hide the other settings.
  useEffect(() => {
    setProject(undefined);
    if (!projectId) return;
    session
      .client()
      .query('projectSettings.get', { projectId })
      .then(setProject, () => undefined);
  }, [session, projectId]);

  // US-132: the section is scrolled to once the settings (and so the section) are rendered.
  const shown = useRef(onSectionShown);
  shown.current = onSectionShown;
  useEffect(() => {
    if (!initialSection || !data || !document.getElementById(`settings-${initialSection}`)) return;
    scrollToSection(initialSection);
    shown.current?.();
  }, [initialSection, data, project]);

  const saved = async <T extends { ok: boolean }>(result: T): Promise<T> => {
    // The forms keep the values just saved; the reload refreshes the effective settings.
    if (result.ok) await load();
    return result;
  };

  return (
    <div className="settings">
      <PageHeader
        title="Settings"
        {...(onOpenSetup
          ? {
              actions: (
                <button className="btn btn-secondary" type="button" onClick={() => onOpenSetup()}>
                  Run setup again
                </button>
              ),
            }
          : {})}
      />
      <SettingsNav
        sections={[
          { id: 'environment', label: 'Environment' },
          ...(theme ? [{ id: 'appearance', label: 'Appearance' }] : []),
          { id: 'agent', label: 'Agent' },
          ...(projectId ? [{ id: 'project', label: 'Project' }] : []),
          ...(projectId ? [{ id: 'mapping', label: 'Specification mapping' }] : []),
          ...(projectId ? [{ id: 'skills', label: 'Skills' }] : []),
          ...(projectId ? [{ id: 'pipeline', label: 'Pipeline' }] : []),
          { id: 'execution', label: 'Execution' },
          ...(projectId ? [{ id: 'rules', label: 'Approval rules' }] : []),
        ]}
        onSelect={scrollToSection}
      />
      <div id="settings-environment" className="settings-card">
        <EnvironmentStatus session={session} {...(onOpenSetup ? { onOpenSetup } : {})} />
      </div>
      {theme && (
        <div id="settings-appearance" className="settings-card">
          <AppearanceSettings theme={theme} />
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {data && (
        <div className="settings-sections">
          <div id="settings-agent" className="settings-card">
            <AgentSettingsForm
              title="Agent defaults (all projects)"
              settings={data.global}
              modelSuggestions={data.modelSuggestions}
              onSave={async (settings) =>
                saved(await session.client().command('settings.saveAgent', { scope: { kind: 'global' }, settings }))
              }
            />
          </div>
          {projectId && (
            <div className="settings-card">
              <AgentSettingsForm
                title="Agent settings for this project (override the defaults)"
                settings={data.project ?? { env: [] }}
                modelSuggestions={data.modelSuggestions}
                onSave={async (settings) =>
                  saved(await session.client().command('settings.saveAgent', { scope: { kind: 'project', projectId }, settings }))
                }
              />
            </div>
          )}
          {projectId && project && (
            <div id="settings-project" className="settings-card">
              <p className="field-hint">
                Specification folder: <code>{layout.root}/</code> (set when the project was created or adopted)
              </p>
              <ProjectSettingsForm
                view={project}
                onSave={(settings) => session.client().command('projectSettings.save', { projectId, settings })}
                onSaveInstructions={(content, expectedHash) =>
                  session.client().command('projectSettings.saveInstructions', { projectId, content, expectedHash })
                }
              />
            </div>
          )}
          {projectId && (
            <div id="settings-mapping" className="settings-card">
              <MappingEditor session={session} projectId={projectId} />
            </div>
          )}
          {projectId && (
            <div id="settings-skills" className="settings-card">
              <SkillsSettings session={session} projectId={projectId} openRequest={openSkill} />
            </div>
          )}
          {projectId && (
            <div id="settings-pipeline" className="settings-card">
              <PipelineEditor
                session={session}
                projectId={projectId}
                onOpenSkill={(skill) => {
                  setOpenSkill((current) => ({ ...skill, key: (current?.key ?? 0) + 1 }));
                  scrollToSection('skills');
                }}
                {...(onOpenStory ? { onOpenStory } : {})}
              />
            </div>
          )}
          <div id="settings-execution" className="settings-card">
            <ExecDefaultsForm
              defaults={data.exec}
              onSave={async (defaults) => saved(await session.client().command('settings.saveExec', { defaults }))}
            />
          </div>
          {projectId && (
            <section id="settings-rules" aria-label="Approval rules" className="settings-card">
              <h2>Approval rules</h2>
              <EffectiveRules
                rules={rules}
                onToggleGlobal={(ruleId, disabled) =>
                  void session.client().command('rules.setGlobalDisabled', { projectId, ruleId, disabled }).then(load)
                }
              />
            </section>
          )}
        </div>
      )}
    </div>
  );
}
