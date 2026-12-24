import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  CustomWidgetManifestSchema,
  WIDGET_NAME_PATTERN,
  type CustomWidgetManifest,
  type PublishedWidgetDescriptor,
} from '../../../src/domain/widgets';
import { RENDERED_DIR, RENDERED_WIDGETS_SUBDIR, WIDGETS_DIR } from '../../../src/lib/constants';
import { isRegisteredWidgetName, type CustomWidgetDefinition } from '../../../src/lib/widgets';
import { exists, type FileEntry } from '../files';
import { compareStrings } from '../order';
import { computeContentHash } from '../state/sync-state';
import { createBuildArtifact, type BuildArtifact, type CollectBuildArtifact } from './build-artifact';

export type WidgetDiscoveryDeps = {
  exists: (filePath: string) => Promise<boolean>;
  readdir: (dirPath: string, options: { withFileTypes: true }) => Promise<FileEntry[]>;
  readFile: (filePath: string, encoding: BufferEncoding) => Promise<string>;
  mkdir: (dirPath: string, options: { recursive: true }) => Promise<string | undefined>;
  writeFile: (filePath: string, content: string) => Promise<void>;
  joinPath: (...segments: string[]) => string;
  dirname: (filePath: string) => string;
};

const defaultDeps: WidgetDiscoveryDeps = {
  exists,
  readdir,
  readFile,
  mkdir,
  writeFile,
  joinPath: path.join,
  dirname: path.dirname,
};

export type DiscoveredCustomWidgets = {
  registry: Map<string, CustomWidgetDefinition>;
  publishedDescriptors: Record<string, PublishedWidgetDescriptor>;
  artifacts: BuildArtifact[];
};

export async function discoverCustomWidgets({
  vaultPath,
  dryRun,
  collectArtifact,
  collectSourceArtifact,
  deps = defaultDeps,
}: {
  vaultPath: string;
  dryRun: boolean;
  collectArtifact?: CollectBuildArtifact;
  collectSourceArtifact?: CollectBuildArtifact;
  deps?: WidgetDiscoveryDeps;
}): Promise<DiscoveredCustomWidgets> {
  const registry = new Map<string, CustomWidgetDefinition>();
  const publishedDescriptors: Record<string, PublishedWidgetDescriptor> = {};
  const artifacts: BuildArtifact[] = [];

  const widgetsRoot = deps.joinPath(vaultPath, WIDGETS_DIR);
  if (!(await deps.exists(widgetsRoot))) {
    return { registry, publishedDescriptors, artifacts };
  }

  const entries = (await deps.readdir(widgetsRoot, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .sort((left, right) => compareStrings({ left: left.name, right: right.name }));

  for (const entry of entries) {
    const widgetName = entry.name.trim().toLowerCase();
    if (!WIDGET_NAME_PATTERN.test(widgetName)) {
      throw new Error(
        `Invalid custom widget directory "${entry.name}" in ${WIDGETS_DIR}/. Names must match ${WIDGET_NAME_PATTERN}.`
      );
    }
    if (isRegisteredWidgetName(widgetName)) {
      throw new Error(
        `Custom widget "${widgetName}" in ${WIDGETS_DIR}/ cannot override built-in widget "${widgetName}".`
      );
    }

    const widgetDir = deps.joinPath(widgetsRoot, entry.name);
    const manifestRelPath = `${WIDGETS_DIR}/${entry.name}/widget.json`;
    const manifestPath = deps.joinPath(widgetDir, 'widget.json');
    let manifest: CustomWidgetManifest = {};
    if (await deps.exists(manifestPath)) {
      const rawManifest = await deps.readFile(manifestPath, 'utf-8');
      collectSourceArtifact?.(createBuildArtifact({ path: manifestRelPath, content: rawManifest }));
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawManifest);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`Invalid JSON in ${manifestRelPath}: ${message}`, { cause: error });
      }
      try {
        manifest = CustomWidgetManifestSchema.parse(parsed);
      } catch (error) {
        if (error instanceof z.ZodError) {
          throw new Error(
            `Invalid widget manifest ${manifestRelPath}: ${JSON.stringify(error.format(), null, 2)}`,
            { cause: error }
          );
        }
        throw error;
      }
    }

    const templateFile = manifest.template ?? 'render.html';
    const scriptFile = manifest.script ?? 'client.js';
    const styleFile = manifest.style ?? 'style.css';

    let templateHtml: string | undefined;
    const templatePath = deps.joinPath(widgetDir, templateFile);
    if (await deps.exists(templatePath)) {
      templateHtml = await deps.readFile(templatePath, 'utf-8');
      collectSourceArtifact?.(createBuildArtifact({ path: `${WIDGETS_DIR}/${entry.name}/${templateFile}`, content: templateHtml }));
    } else if (manifest.template) {
      throw new Error(`Custom widget "${widgetName}" declares template "${manifest.template}", but the file was not found.`);
    }

    let moduleUrl: string | undefined;
    const scriptPath = deps.joinPath(widgetDir, scriptFile);
    if (await deps.exists(scriptPath)) {
      const scriptContent = await deps.readFile(scriptPath, 'utf-8');
      collectSourceArtifact?.(createBuildArtifact({ path: `${WIDGETS_DIR}/${entry.name}/${scriptFile}`, content: scriptContent }));
      const hash = computeContentHash(scriptContent).slice(0, 10);
      const filename = `${widgetName}.${hash}.js`;
      const artifactRelPath = `${RENDERED_DIR}/${RENDERED_WIDGETS_SUBDIR}/${filename}`;
      const artifact = createBuildArtifact({ path: artifactRelPath, content: scriptContent });
      artifacts.push(artifact);
      collectArtifact?.(artifact);
      if (!dryRun) {
        const outPath = deps.joinPath(vaultPath, artifactRelPath);
        await deps.mkdir(deps.dirname(outPath), { recursive: true });
        await deps.writeFile(outPath, scriptContent);
      }
      moduleUrl = `/media/${WIDGETS_DIR}/${filename}`;
    } else if (manifest.script) {
      throw new Error(`Custom widget "${widgetName}" declares script "${manifest.script}", but the file was not found.`);
    }

    let styleUrl: string | undefined;
    const stylePath = deps.joinPath(widgetDir, styleFile);
    if (await deps.exists(stylePath)) {
      const styleContent = await deps.readFile(stylePath, 'utf-8');
      collectSourceArtifact?.(createBuildArtifact({ path: `${WIDGETS_DIR}/${entry.name}/${styleFile}`, content: styleContent }));
      const hash = computeContentHash(styleContent).slice(0, 10);
      const filename = `${widgetName}.${hash}.css`;
      const artifactRelPath = `${RENDERED_DIR}/${RENDERED_WIDGETS_SUBDIR}/${filename}`;
      const artifact = createBuildArtifact({ path: artifactRelPath, content: styleContent });
      artifacts.push(artifact);
      collectArtifact?.(artifact);
      if (!dryRun) {
        const outPath = deps.joinPath(vaultPath, artifactRelPath);
        await deps.mkdir(deps.dirname(outPath), { recursive: true });
        await deps.writeFile(outPath, styleContent);
      }
      styleUrl = `/media/${WIDGETS_DIR}/${filename}`;
    } else if (manifest.style) {
      throw new Error(`Custom widget "${widgetName}" declares style "${manifest.style}", but the file was not found.`);
    }

    if (templateHtml === undefined && !moduleUrl) {
      throw new Error(
        `Custom widget "${widgetName}" in ${WIDGETS_DIR}/${entry.name} must provide at least "${templateFile}" or "${scriptFile}".`
      );
    }

    registry.set(widgetName, {
      name: widgetName,
      ...(manifest.placeholder ? { placeholder: manifest.placeholder } : {}),
      ...(manifest.minHeightClass ? { minHeightClass: manifest.minHeightClass } : {}),
      ...(moduleUrl ? { moduleUrl } : {}),
      ...(styleUrl ? { styleUrl } : {}),
      ...(templateHtml !== undefined ? { templateHtml } : {}),
      ...(manifest.props ? { propsSchema: manifest.props } : {}),
      ...(manifest.strictProps !== undefined ? { strictProps: manifest.strictProps } : {}),
    });

    publishedDescriptors[widgetName] = {
      name: widgetName,
      ...(moduleUrl ? { moduleUrl } : {}),
      ...(styleUrl ? { styleUrl } : {}),
    };
  }

  return { registry, publishedDescriptors, artifacts };
}
