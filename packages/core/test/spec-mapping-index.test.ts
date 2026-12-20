// SPDX-License-Identifier: Apache-2.0
// US-177 / US-178 (D43, ADR-037): the specification mapping read by the indexer — WorkspaceIndexer (application) +
// WorkspaceFiles (workspace-fs) + IndexRepository (sqlite), with files in the format of the Claude Code skills.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { ExternalChangeReconciler, MAPPING_PATH, SelfWriteRegistry, WorkspaceIndexer, serializeMappingYaml } from '@specforge/application';
import { STANDARD_MAPPING, type SpecMapping } from '@specforge/domain';
import { IndexRepository, MIGRATIONS, ProjectRepository, openDatabase, type OpenDatabase } from '@specforge/sqlite';
import { WorkspaceFiles } from '@specforge/workspace-fs';
import { afterEach, describe, expect, it } from 'vitest';

const opened: OpenDatabase[] = [];
afterEach(() => {
  for (const db of opened.splice(0)) db.close();
});

function write(root: string, rel: string, content: string) {
  const full = join(root, ...rel.split('/'));
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, content);
}

/** A story as the generate-userstories Claude skill writes it: no `kind`, no `approval`. */
const skillStory = (id: string, status: string, extra = '', body = '') =>
  `---\nid: ${id}\ntitle: Story ${id}\nstatus: ${status}\nsize: S\nepic: plattform\n${extra}---\n\n## Business Value\nValue.\n${body}`;

const PMD: SpecMapping = {
  ...STANDARD_MAPPING,
  storyStatus: {
    'ready for development': { status: 'ready' },
    'in progress': { status: 'in_progress' },
    blocked: { status: 'backlog', blocked: true },
  },
  approvalDefaults: { story: 'approved', intent: 'approved' },
};

async function setup() {
  const root = mkdtempSync(join(tmpdir(), 'sf-map-'));
  const db = openDatabase({ dir: mkdtempSync(join(tmpdir(), 'sf-map-db-')) });
  opened.push(db);
  await new ProjectRepository(db.db).create({ id: 'p1', name: 'P', workspacePath: root, vcsMode: 'git', baseBranch: 'main' });
  const files = new WorkspaceFiles(root);
  const store = new IndexRepository(db.sqlite);
  const indexer = new WorkspaceIndexer(files, store, { specRoot: 'spec' });
  return { root, db, store, indexer };
}

const artifact = (db: OpenDatabase, path: string) =>
  db.sqlite.prepare('select kind, approval_state, parse_state, parse_error from artifact where path = ?').get(path) as
    { kind: string; approval_state: string; parse_state: string; parse_error: string | null } | undefined;
const storyRow = (db: OpenDatabase, id: string) =>
  db.sqlite
    .prepare(
      'select title, board_status, approval_state, epic_id, epic_name, blocked_reason, status_value, status_issue from story where story_id = ?',
    )
    .get(id) as Record<string, string | null> | undefined;

describe('US-177 AC-2: projects without a mapping file index exactly as before', () => {
  it('a file without `kind:` stays `other`, even in the stories folder', async () => {
    const { root, db, indexer } = await setup();
    write(root, 'spec/04_user_stories/US-001-java.md', skillStory('US-001', 'done'));
    write(root, 'spec/01_intent/intent.md', '# Intent\n');
    expect(await indexer.indexAll('p1')).toMatchObject({ indexed: 2, invalid: 0 });
    expect(artifact(db, 'spec/04_user_stories/US-001-java.md')).toMatchObject({ kind: 'other', approval_state: 'draft' });
    expect(artifact(db, 'spec/01_intent/intent.md')).toMatchObject({ kind: 'other' });
    expect(storyRow(db, 'US-001')).toBeUndefined();
    expect(indexer.mappingState()).toEqual({ source: 'none', issues: [] });
  });
});

describe('US-177 AC-4: migration 50 and a re-index when the mapping changes', () => {
  it('adds the mapping hash and the story columns; a new, changed or removed mapping file re-indexes every file', async () => {
    expect(MIGRATIONS.find((m) => m.version === 50)?.name).toBe('specification_mapping');
    const { root, db, store, indexer } = await setup();
    write(root, 'spec/04_user_stories/US-001-java.md', skillStory('US-001', 'ready for development'));
    await indexer.indexAll('p1');
    expect(store.mappingHash('p1')).toBeNull();

    // The story file is unchanged (same size and modification time), yet the new mapping applies to it.
    write(root, MAPPING_PATH, serializeMappingYaml(PMD));
    const result = await indexer.indexAll('p1');
    expect(result.changed).toContain('spec/04_user_stories/US-001-java.md');
    expect(storyRow(db, 'US-001')).toMatchObject({
      board_status: 'ready',
      approval_state: 'approved',
      status_value: 'ready for development',
    });
    expect(store.mappingHash('p1')).toMatch(/^[0-9a-f]+$/);
    expect(indexer.mappingState()).toMatchObject({ source: 'file', issues: [] });

    rmSync(join(root, '.specforge'), { recursive: true });
    await indexer.indexAll('p1');
    expect(storyRow(db, 'US-001')).toBeUndefined();
    expect(store.mappingHash('p1')).toBeNull();
  });
});

describe('US-177 AC-1: an invalid mapping file keeps the last valid mapping in force', () => {
  it('reports the issues and keeps indexing with the previous mapping', async () => {
    const { root, db, indexer } = await setup();
    write(root, 'spec/04_user_stories/US-001-java.md', skillStory('US-001', 'blocked'));
    write(root, MAPPING_PATH, serializeMappingYaml(PMD));
    await indexer.indexAll('p1');
    write(root, MAPPING_PATH, 'version: 1\nartifacts:\n  - {pattern: "../x/*.md", kind: story}\n');
    await indexer.indexAll('p1');
    expect(indexer.mappingState()).toMatchObject({ source: 'file', issues: [{ path: 'artifacts[0].pattern' }] });
    expect(storyRow(db, 'US-001')).toMatchObject({ board_status: 'backlog', blocked_reason: '' });

    write(root, MAPPING_PATH, 'version: [1');
    await indexer.indexAll('p1');
    expect(indexer.mappingState().issues[0]!.message).toMatch(/not valid YAML/);
    expect(storyRow(db, 'US-001')).toMatchObject({ board_status: 'backlog' });
  });
});

describe('US-178: index specification files through the mapping', () => {
  it('AC-1: kinds from the patterns, explicit `kind:` wins, supporting files, files without front matter', async () => {
    const { root, db, indexer } = await setup();
    write(root, MAPPING_PATH, serializeMappingYaml(PMD));
    write(root, 'spec/01_intent/intent.md', '# Intent – PNR Management Dashboard\n\nText.\n');
    write(root, 'spec/02_requirements/README.md', '# Requirements\n');
    write(root, 'spec/03_design/technical_design/technical_decisions.md', '# Decisions\n\n### ADR-001: Modular monolith\nText.\n');
    write(root, 'spec/03_design/technical_design/module/_TEMPLATE.md', '# Template\n');
    write(root, 'spec/04_user_stories/US-002-x.md', '---\nkind: design\n---\n# Not a story\n');
    write(root, 'spec/04_user_stories/US-003-y.md', skillStory('US-003', 'done'));
    write(root, 'spec/notes.md', '# Loose note\n');
    expect(await indexer.indexAll('p1')).toMatchObject({ invalid: 0 });
    expect(artifact(db, 'spec/01_intent/intent.md')).toMatchObject({ kind: 'intent', approval_state: 'approved' });
    expect(artifact(db, 'spec/02_requirements/README.md')).toMatchObject({ kind: 'supporting' });
    expect(artifact(db, 'spec/03_design/technical_design/technical_decisions.md')).toMatchObject({
      kind: 'design',
      approval_state: 'draft',
    });
    expect(artifact(db, 'spec/03_design/technical_design/module/_TEMPLATE.md')).toMatchObject({ kind: 'supporting' });
    expect(artifact(db, 'spec/04_user_stories/US-002-x.md')).toMatchObject({ kind: 'design' });
    expect(artifact(db, 'spec/04_user_stories/US-003-y.md')).toMatchObject({ kind: 'story', approval_state: 'approved' });
    expect(artifact(db, 'spec/notes.md')).toMatchObject({ kind: 'other' });
  });

  it('AC-2: a story needs an id; the title falls back to the first heading; unknown status values are issues in Backlog', async () => {
    const { root, db, indexer } = await setup();
    write(root, MAPPING_PATH, serializeMappingYaml(PMD));
    write(root, 'spec/04_user_stories/US-004-z.md', '---\nid: US-004\nstatus: parked\n---\n\n# Park the old importer\n');
    write(root, 'spec/04_user_stories/US-005-q.md', '# No front matter at all\n');
    const result = await indexer.indexAll('p1');
    expect(result.invalid).toBe(1);
    expect(storyRow(db, 'US-004')).toMatchObject({
      title: 'Park the old importer',
      board_status: 'backlog',
      status_value: 'parked',
      status_issue: 'Unknown status "parked"',
    });
    expect(artifact(db, 'spec/04_user_stories/US-005-q.md')).toMatchObject({
      parse_state: 'invalid',
      parse_error: expect.stringMatching(/Missing or invalid US id/),
    });
  });

  it('AC-3: Backlog + blocked sets the Blocked marker with the blocker section; the own-format key does the same', async () => {
    const { root, db, indexer } = await setup();
    write(root, MAPPING_PATH, serializeMappingYaml(PMD));
    write(
      root,
      'spec/04_user_stories/US-006-a.md',
      skillStory(
        'US-006',
        'blocked',
        '',
        '\n## Blockers\n- ADR-001 (modularer Monolith) – Abnahme steht aus.\n\n## Implementation Details\nNone.\n',
      ),
    );
    write(root, 'spec/04_user_stories/US-007-b.md', skillStory('US-007', 'blocked'));
    write(
      root,
      'spec/04_user_stories/US-008-c.md',
      '---\nkind: story\nid: US-008\ntitle: Own format\napproval: approved\nstatus: backlog\nblocked: Waiting for the API contract\n---\nBody\n',
    );
    await indexer.indexAll('p1');
    expect(storyRow(db, 'US-006')).toMatchObject({
      board_status: 'backlog',
      blocked_reason: 'ADR-001 (modularer Monolith) – Abnahme steht aus.',
      status_value: 'blocked',
    });
    expect(storyRow(db, 'US-007')).toMatchObject({ blocked_reason: '' });
    expect(storyRow(db, 'US-008')).toMatchObject({ board_status: 'backlog', blocked_reason: 'Waiting for the API contract' });
  });

  it('AC-4: the dependencies section gives blocking dependencies unless `depends_on` is present', async () => {
    const { root, db, indexer } = await setup();
    write(root, MAPPING_PATH, serializeMappingYaml(PMD));
    const deps =
      '\n## Dependencies\n- US-002 (Spring Boot 4.2) – not technical.\n- US-001: Java 25\n- see the ADR\n\n## Blockers\n- none\n';
    write(root, 'spec/04_user_stories/US-003-a.md', skillStory('US-003', 'backlog', '', deps));
    write(root, 'spec/04_user_stories/US-004-b.md', skillStory('US-004', 'backlog', 'depends_on: [US-005]\n', deps));
    await indexer.indexAll('p1');
    const rows = db.sqlite
      .prepare('select from_story, to_story, type, rationale from story_dependency order by from_story, to_story')
      .all();
    expect(rows).toEqual([
      { from_story: 'US-003', to_story: 'US-001', type: 'blocking', rationale: 'Java 25' },
      { from_story: 'US-003', to_story: 'US-002', type: 'blocking', rationale: '(Spring Boot 4.2) – not technical.' },
      { from_story: 'US-004', to_story: 'US-005', type: 'blocking', rationale: null },
    ]);
  });

  it('AC-5: a non-id epic value is an epic name without a link issue; approval defaults apply only without `approval:`', async () => {
    const { root, db, indexer } = await setup();
    write(root, MAPPING_PATH, serializeMappingYaml({ ...PMD, epicFiles: { modularisierung: 'EP-002' } }));
    write(root, 'spec/04_user_stories/US-001-a.md', skillStory('US-001', 'done'));
    write(
      root,
      'spec/04_user_stories/US-002-b.md',
      skillStory('US-002', 'done', 'approval: draft\n').replace('epic: plattform', 'epic: modularisierung'),
    );
    await indexer.indexAll('p1');
    expect(storyRow(db, 'US-001')).toMatchObject({ epic_id: null, epic_name: 'plattform', approval_state: 'approved' });
    expect(storyRow(db, 'US-002')).toMatchObject({ epic_id: 'EP-002', epic_name: 'modularisierung', approval_state: 'draft' });
    const links = db.sqlite.prepare("select target_ref from trace_link where target_ref = 'plattform'").all();
    expect(links).toEqual([]);
  });

  it('AC-6: a pmd-like repository yields 16 stories, 1 intent and supporting files, with no file changed', async () => {
    const { root, db, indexer } = await setup();
    write(root, MAPPING_PATH, serializeMappingYaml(PMD));
    write(root, 'spec/01_intent/intent.md', '# Intent – PNR Management Dashboard\n\n| | |\n|---|---|\n| **Stand** | 2026-12-13 |\n');
    write(root, 'spec/README.md', '# Spec\n');
    write(root, 'spec/04_user_stories/README.md', '# Stories\n');
    write(root, 'spec/04_user_stories/backlog.md', '# Backlog\n| blocked | 14 |\n');
    for (let n = 1; n <= 16; n++) {
      const id = `US-${String(n).padStart(3, '0')}`;
      write(
        root,
        `spec/04_user_stories/${id}-story.md`,
        skillStory(id, n <= 2 ? 'done' : 'blocked', '', '\n## Blockers\n- ADR-001 open.\n'),
      );
    }
    const hashes = () =>
      Object.fromEntries(
        walk(join(root, 'spec')).map((f) => [relative(root, f), createHash('sha256').update(readFileSync(f)).digest('hex')]),
      );
    const before = hashes();
    await indexer.indexAll('p1');
    expect(hashes()).toEqual(before);
    const kinds = db.sqlite.prepare('select kind, count(*) n from artifact group by kind order by kind').all();
    expect(kinds).toEqual([
      { kind: 'intent', n: 1 },
      { kind: 'story', n: 16 },
      { kind: 'supporting', n: 3 },
    ]);
    const columns = db.sqlite
      .prepare('select board_status, blocked_reason is not null as blocked, count(*) n from story group by 1, 2 order by 1, 2')
      .all();
    expect(columns).toEqual([
      { board_status: 'backlog', blocked: 1, n: 14 },
      { board_status: 'done', blocked: 0, n: 2 },
    ]);
  });
});

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

describe("US-180 AC-1: a status edit reverted by SpecForge goes back in the file's own vocabulary", () => {
  it('restores `status: ready for development` and changes only that line', async () => {
    const { root, store, indexer } = await setup();
    write(root, MAPPING_PATH, serializeMappingYaml(PMD));
    const path = 'spec/04_user_stories/US-001.md';
    const before = skillStory('US-001', 'ready for development', '# owner: team\n');
    write(root, path, before);
    await indexer.indexAll('p1');
    write(root, path, before.replace('ready for development', 'done'));
    const reconciler = new ExternalChangeReconciler(new WorkspaceFiles(root), indexer, store, new SelfWriteRegistry(), () => undefined);
    await reconciler.handle('p1', [path]);
    expect(readFileSync(join(root, path), 'utf8')).toBe(before);
  });
});
