import { readFile, readdir } from 'fs/promises';
import path from 'path';
import { describe, expect, it } from 'vitest';

async function listTypeScriptFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return listTypeScriptFiles(entryPath);
    return entry.isFile() && (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) ? [entryPath] : [];
  }));
  return nested.flat();
}

describe('script architecture boundaries', () => {
  it('keeps core independent from adapters, application orchestration, CLI, and infrastructure', async () => {
    const files = await listTypeScriptFiles(path.join(process.cwd(), 'scripts', 'core'));
    for (const file of files) {
      const source = await readFile(file, 'utf-8');
      expect(source, file).not.toMatch(/from ['"].*(?:adapters|application|cli|infrastructure)\//);
    }
  });

  it('keeps application orchestration independent from concrete adapter modules', async () => {
    const files = await listTypeScriptFiles(path.join(process.cwd(), 'scripts', 'application'));
    for (const file of files) {
      const source = await readFile(file, 'utf-8');
      expect(source, file).not.toMatch(/from ['"].*adapters\/wordpress\//);
    }
  });

  it('keeps WordPress implementation and tests inside its adapter package', async () => {
    const scriptFiles = await listTypeScriptFiles(path.join(process.cwd(), 'scripts'));
    const misplaced = scriptFiles.filter((file) => (
      path.basename(file).toLowerCase().includes('wordpress')
      && !file.includes(`${path.sep}adapters${path.sep}wordpress${path.sep}`)
    ));
    expect(misplaced).toEqual([]);
  });

  it('keeps Worker runtime, templates, and vault resolver decoupled from scripts, AWS SDK, and process.env', async () => {
    const runtimeDirs = [
      path.join(process.cwd(), 'src', 'worker'),
      path.join(process.cwd(), 'src', 'templates'),
    ];
    for (const dir of runtimeDirs) {
      const files = await listTypeScriptFiles(dir);
      for (const file of files) {
        const source = await readFile(file, 'utf-8');
        expect(source, file).not.toMatch(/from ['"].*scripts\//);
        expect(source, file).not.toMatch(/@aws-sdk\//);
        expect(source, file).not.toMatch(/process\.env/);
      }
    }

    const vaultSource = await readFile(path.join(process.cwd(), 'src', 'lib', 'vault.ts'), 'utf-8');
    expect(vaultSource).not.toMatch(/@aws-sdk\//);
    expect(vaultSource).not.toMatch(/from ['"]node:/);
    expect(vaultSource).not.toMatch(/process\.env/);
  });
});
