import { select } from '@inquirer/prompts';
import type { Registry, Site } from '../../src/domain/registry';
import { createConfiguredPlatformAdapters } from '../adapters/catalog';
import type { ExecutableCommand, PublishCommand, SyncCommand } from '../cli/command';
import {
  createNativeSitePlan,
  createPublicationPlan,
  formatPublicationPlan,
} from '../core/publishing/publication-plan';
import {
  createPlatformRegistry,
  executePublication,
  type PreparedPublication,
  type PublicationTarget,
} from '../core/publishing/platform-adapter';
import { assertOperationPlanFingerprint, createCompositeOperationPlan, formatOperationPlan } from '../core/publishing/operation-plan';
import { formatPublicationScope } from '../core/publishing/publication-scope';
import { exists } from '../core/files';
import { normalizeThumbnailSizes } from '../../src/lib/responsive-images';
import { createPublicationImagePreparation } from '../core/content/publication-images';
import { prepareNativeSite } from '../infrastructure/native/storage';
import { configureLocalEnvironment, deployApplication } from '../infrastructure/cloudflare/deployment';
import { buildSite } from './build-site';
import { loadResolvedSiteConfig } from '../core/content/site-config';
import { publicationStageTimer } from '../infrastructure/stage-timing';
import type { StageTimer } from '../core/stage-timing';
import { prepareSourceRepository } from '../infrastructure/native/source-repository';
import { prepareVaultInstructions, type PreparedVaultInstructions } from '../infrastructure/native/vault-instructions';

async function selectSite({
  registry,
  command,
}: {
  registry: Registry;
  command: ExecutableCommand;
}): Promise<Site> {
  if (registry.sites.length === 0) throw new Error('No sites are configured in registry.json.');

  const selectedSiteId = command.siteId || await select({
    message: `Select a site for ${command.kind}:`,
    choices: registry.sites.map((site) => ({
      name: `${site.siteId} (${site.domain || 'no domain'})`,
      value: site.siteId,
      description: `Vault: ${site.vaultPath}`,
    })),
  });
  const site = registry.sites.find((candidate) => candidate.siteId === selectedSiteId);
  if (!site) throw new Error(`Site "${selectedSiteId}" was not found in registry.json.`);
  if (command.kind === 'configure') return site;
  if (!(await exists(site.vaultPath))) throw new Error(`The local vaultPath does not exist: ${site.vaultPath}`);
  if ((command.kind === 'sync' || command.kind === 'deploy' || command.kind === 'publish') && !site.bucketName) {
    throw new Error(`"bucketName" is not configured for site [${site.siteId}].`);
  }
  return site;
}

function platformRegistryFor(site: Site) {
  return createPlatformRegistry({ adapters: createConfiguredPlatformAdapters({ site }) });
}

async function runImport({ command, site, registry }: {
  command: Extract<ExecutableCommand, { kind: 'import' }>;
  site: Site;
  registry: Registry;
}): Promise<void> {
  const adapter = platformRegistryFor(site).get({ id: command.publisherId });
  if (!adapter.importResource) {
    throw new Error(`Publisher "${adapter.id}" does not support imports.`);
  }
  await adapter.importResource({
    site,
    registry,
    resource: command.resource,
    dryRun: command.dryRun,
  });
}

async function runStateInitialization({ command, site, registry }: {
  command: Extract<ExecutableCommand, { kind: 'initialize-platform-state' }>;
  site: Site;
  registry: Registry;
}): Promise<void> {
  const adapter = platformRegistryFor(site).get({ id: command.publisherId });
  if (!adapter.initializeState) {
    throw new Error(`Publisher "${adapter.id}" does not support state initialization.`);
  }
  const build = await buildSite({ site, registry, dryRun: command.dryRun, verbose: command.verbose, mode: adapter.buildMode || 'native' });
  await adapter.initializeState({
    site,
    registry,
    allIndices: build.allIndices,
    contentSnapshot: build.contentSnapshot,
    rootIndex: build.vaultRootIndex,
    dryRun: command.dryRun,
    verbose: command.verbose,
  });
}

async function runPublication({ command, site, registry, stageTimer, instructions }: {
  command: SyncCommand | PublishCommand;
  site: Site;
  registry: Registry;
  stageTimer: StageTimer;
  instructions: PreparedVaultInstructions;
}): Promise<void> {
  const platformRegistry = platformRegistryFor(site);
  if (command.kind !== 'publish' && command.deleteRemoteFiles && platformRegistry.list().some((adapter) => adapter.buildMode === 'content')) {
    throw new Error('Native sync --delete cannot safely reconcile adapter-owned asset distributions sharing this site prefix. Run without --delete; adapter asset cleanup is not implemented.');
  }
  const adapter = command.kind === 'publish' ? platformRegistry.get({ id: command.publisherId }) : undefined;
  const mode = adapter?.buildMode || 'native';
  const build = await stageTimer.measure({
    stage: 'build.total',
    run: () => buildSite({ site, registry, dryRun: command.dryRun, verbose: command.verbose, stageTimer, prepareOnly: true, mode }),
  });
  const prepareImages = mode === 'content' ? createPublicationImagePreparation({
    vaultPath: site.vaultPath,
    thumbnailSizes: normalizeThumbnailSizes(site.thumbnailSizes || registry.thumbnailSizes),
    publicFiles: build.vaultRootIndex.publicFiles,
    assetFiles: build.vaultRootIndex.assetFiles || [],
  }) : undefined;
  const preparedPublications: PreparedPublication<unknown>[] = [];
  const publisherIds = command.kind === 'publish' ? [command.publisherId] : [];
  for (const publisherId of publisherIds) {
    const adapter = platformRegistry.get({ id: publisherId });
    const prepared = await stageTimer.measure({
      stage: 'publisher.prepare',
      run: () => adapter.preparePublication({
        site,
        registry,
        allIndices: build.allIndices,
        contentSnapshot: build.contentSnapshot,
        rootIndex: build.vaultRootIndex,
        generatedArtifacts: build.generatedArtifacts,
        prepareImages,
        targetSlugs: command.kind === 'publish' && command.targetSlugs ? [...command.targetSlugs] : undefined,
        force: command.kind === 'publish' && command.force,
        dryRun: command.dryRun,
        verbose: command.verbose,
      }),
    });
    if (prepared) preparedPublications.push(prepared);
  }

  if (mode === 'content' && preparedPublications.some((publication) => !publication.distribution)) {
    throw new Error('Content-only adapters must declare their distribution assets before applying.');
  }
  const nativeSitePlan = createNativeSitePlan({
    contentSnapshot: build.contentSnapshot,
    rootIndex: build.vaultRootIndex,
    renderedArtifacts: build.renderedContent.artifacts,
    deleteRemoteFiles: command.deleteRemoteFiles,
  });
  const storage = await prepareNativeSite({
    site, registry, generatedArtifacts: [...build.generatedArtifacts, ...preparedPublications.flatMap((publication) => publication.generatedArtifacts || [])], contentSnapshot: build.contentSnapshot, sourceArtifacts: [...build.sourceArtifacts, ...preparedPublications.flatMap((publication) => publication.sourceArtifacts || [])],
    deleteRemoteFiles: command.deleteRemoteFiles,
    verbose: command.verbose, stageTimer,
    remindFullSync: command.kind === 'publish' && mode === 'native',
    scope: mode === 'content'
      ? { kind: 'assets', paths: preparedPublications.flatMap((publication) => publication.distribution?.assets || []) }
      : command.kind === 'publish' ? { kind: 'incremental' } : { kind: 'full' },
    publicFiles: build.vaultRootIndex.publicFiles,
  });
  try {
    const publicationPlan = createPublicationPlan({ nativeSitePlan, nativeStoragePlan: storage.plan, publications: preparedPublications,
      localPlans: [{ id: 'notopress-vault-instructions', plan: instructions.plan }],
    });
    console.log(`\n${formatPublicationScope({
      publisherId: command.kind === 'publish' ? command.publisherId : undefined,
      targetSlugs: command.kind === 'publish' ? command.targetSlugs : undefined,
      storagePlan: storage.plan,
      dryRun: command.dryRun,
    })}`);
    console.log(`\n${formatPublicationPlan({ plan: publicationPlan })}`);
    assertOperationPlanFingerprint({
      label: 'NotoPress publication',
      plan: publicationPlan,
      expectedFingerprint: command.expectedPlanFingerprint,
    });
    if (command.expectedPlanFingerprint) {
      console.log(`✅ NotoPress publication plan fingerprint matched: ${publicationPlan.fingerprint}`);
    }

    const targets: PublicationTarget[] = preparedPublications.map((publication) => ({ publication }));
    await executePublication({
      targets,
      applyNativeSite: async () => {
        await instructions.apply({ dryRun: command.dryRun });
        await storage.apply({ dryRun: command.dryRun });
      },
      dryRun: command.dryRun,
    });

    if (command.dryRun) {
      console.log('\n✅ Dry run completed successfully!');
      return;
    }
    console.log(command.kind === 'publish'
      ? '\n✅ Distribution upload and publisher apply completed successfully!'
      : '\n✅ Sync and registry upload successfully completed!');
    if (command.kind === 'deploy') await deployApplication({ site: build.resolvedSite });
  } finally {
    await storage.close();
  }
}

export async function runCommand({ command, registry, stageTimer = publicationStageTimer }: {
  command: ExecutableCommand;
  registry: Registry;
  stageTimer?: StageTimer;
}): Promise<void> {
  if (command.dryRun) console.log('\n🏜️  DRY RUN MODE ENABLED - No changes will be made.');
  const site = await selectSite({ registry, command });
  if (command.kind === 'configure') {
    // Runtime configuration can select a site whose vault is on another machine.
    let resolvedSite = site;
    if (await exists(site.vaultPath)) {
      resolvedSite = (await loadResolvedSiteConfig({ site })).site;
      await (await prepareVaultInstructions({ vaultPath: site.vaultPath })).apply({ dryRun: command.dryRun });
    }
    if (!command.dryRun) await configureLocalEnvironment({ site: resolvedSite });
    return;
  }
  const instructions = await prepareVaultInstructions({ vaultPath: site.vaultPath });
  if (command.kind === 'initialize-sources') {
    const prepared = await prepareSourceRepository({ vaultPath: site.vaultPath });
    const plan = createCompositeOperationPlan({ kind: 'notopress-source-setup', components: [
      { id: 'notopress-source-git', plan: prepared.plan },
      { id: 'notopress-vault-instructions', plan: instructions.plan },
    ] });
    console.log(formatOperationPlan({ label: 'Source Git operations', plan: prepared.plan, serializeOperation: (operation) => operation }));
    console.log(formatOperationPlan({ label: 'Source Git initialization', plan, serializeOperation: (operation) => operation }));
    assertOperationPlanFingerprint({ label: 'Source Git initialization', plan, expectedFingerprint: command.expectedPlanFingerprint });
    await instructions.apply({ dryRun: command.dryRun });
    await prepared.apply({ dryRun: command.dryRun });
    console.log(command.dryRun ? 'Source Git dry run completed. No files changed.' : 'Source Git ready. No source files were committed or pushed. Review git status before committing.');
    return;
  }
  if (command.kind === 'import') {
    await instructions.apply({ dryRun: command.dryRun });
    await runImport({ command, site, registry });
    return;
  }
  if (command.kind === 'initialize-platform-state') {
    await instructions.apply({ dryRun: command.dryRun });
    await runStateInitialization({ command, site, registry });
    return;
  }
  await stageTimer.measure({
    stage: 'publication.total', run: () => runPublication({ command, site, registry, stageTimer, instructions }),
  });
}
