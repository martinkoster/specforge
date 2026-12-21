// SPDX-License-Identifier: Apache-2.0
// Settings area (UF-08): agent defaults, project overrides, execution defaults and effective approval rules
// (US-014 AC-3, US-015); environment status with re-run health check and setup wizard (US-110); project skills (US-119);
// the project pipeline editor (US-173). US-244 (D53): the sections are tabs, one visible at a time.
import { Dialog, PageHeader } from '../components/index.js';
// Imported directly (not through the barrel): keeps it out of the start chunk (US-147).
import { AreaTabs } from '../components/AreaTabs.js';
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

const SECTION_PREFIX = 'settings-';

/** The section named by the URL fragment (`#settings-pipeline`), if any. */
const fragmentSection = (): string | null =>
  window.location.hash.startsWith(`#${SECTION_PREFIX}`) ? window.location.hash.slice(SECTION_PREFIX.length + 1) : null;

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

  const sections = [
    { id: 'environment', label: 'Environment' },
    ...(theme ? [{ id: 'appearance', label: 'Appearance' }] : []),
    { id: 'agent', label: 'Agent' },
    ...(projectId ? [{ id: 'project', label: 'Project' }] : []),
    ...(projectId ? [{ id: 'mapping', label: 'Specification mapping' }] : []),
    ...(projectId ? [{ id: 'skills', label: 'Skills' }] : []),
    ...(projectId ? [{ id: 'pipeline', label: 'Pipeline' }] : []),
    { id: 'execution', label: 'Execution' },
    ...(projectId ? [{ id: 'rules', label: 'Approval rules' }] : []),
  ];
  // US-244: one section at a time; a deep link (initialSection, the fragment) picks the tab.
  const [section, setSectionState] = useState(() => initialSection ?? fragmentSection() ?? 'environment');
  const current = sections.some((s) => s.id === section) ? section : 'environment';
  const showSection = useCallback((id: string) => {
    setSectionState(id);
    window.history.replaceState(window.history.state, '', `#${SECTION_PREFIX}${id}`);
  }, []);
  /** US-244 AC-3: an editor with unsaved changes, and the tab waiting for *Discard changes?*. */
  const dirty = useRef(false);
  const [guard, setGuard] = useState<string | null>(null);
  const trackDirty = (d: boolean) => {
    dirty.current = d;
  };
  const choose = (id: string) => (dirty.current ? setGuard(id) : showSection(id));

  // US-132: a link opens its section (tab).
  const shown = useRef(onSectionShown);
  shown.current = onSectionShown;
  useEffect(() => {
    if (!initialSection) return;
    showSection(initialSection);
    shown.current?.();
  }, [initialSection, showSection]);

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
      {error && <p role="alert">{error}</p>}
      <AreaTabs label="Settings sections" idPrefix="settings" tabs={sections} selected={current} onSelect={choose}>
        {current === 'environment' && (
          <div id="settings-environment" className="settings-card">
            <EnvironmentStatus session={session} {...(onOpenSetup ? { onOpenSetup } : {})} />
          </div>
        )}
        {current === 'appearance' && theme && (
          <div id="settings-appearance" className="settings-card">
            <AppearanceSettings theme={theme} />
          </div>
        )}
        {current === 'agent' && (
          <div className="settings-sections">
            <div id="settings-agent" className="settings-card">
              {data && (
                <AgentSettingsForm
                  title="Agent defaults (all projects)"
                  settings={data.global}
                  modelSuggestions={data.modelSuggestions}
                  onSave={async (settings) =>
                    saved(await session.client().command('settings.saveAgent', { scope: { kind: 'global' }, settings }))
                  }
                />
              )}
            </div>
            {data && projectId && (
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
          </div>
        )}
        {current === 'project' && projectId && project && (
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
        {current === 'mapping' && projectId && (
          <div id="settings-mapping" className="settings-card">
            <MappingEditor session={session} projectId={projectId} onDirtyChange={trackDirty} />
          </div>
        )}
        {current === 'skills' && projectId && (
          <div id="settings-skills" className="settings-card">
            <SkillsSettings session={session} projectId={projectId} openRequest={openSkill} />
          </div>
        )}
        {current === 'pipeline' && projectId && (
          <div id="settings-pipeline" className="settings-card">
            <PipelineEditor
              session={session}
              projectId={projectId}
              onDirtyChange={trackDirty}
              onOpenSkill={(skill) => {
                setOpenSkill((request) => ({ ...skill, key: (request?.key ?? 0) + 1 }));
                choose('skills');
              }}
              {...(onOpenStory ? { onOpenStory } : {})}
            />
          </div>
        )}
        {current === 'execution' && (
          <div id="settings-execution" className="settings-card">
            {data && (
              <ExecDefaultsForm
                defaults={data.exec}
                onSave={async (defaults) => saved(await session.client().command('settings.saveExec', { defaults }))}
              />
            )}
          </div>
        )}
        {current === 'rules' && projectId && (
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
      </AreaTabs>
      {guard && (
        <Dialog
          role="alertdialog"
          title="Discard changes?"
          description="This section has unsaved changes."
          onClose={() => setGuard(null)}
          footer={
            <>
              <button className="btn btn-secondary" type="button" onClick={() => setGuard(null)}>
                Keep editing
              </button>
              <button
                className="btn btn-danger"
                type="button"
                onClick={() => {
                  const next = guard;
                  setGuard(null);
                  dirty.current = false;
                  showSection(next);
                }}
              >
                Discard
              </button>
            </>
          }
        />
      )}
    </div>
  );
}
