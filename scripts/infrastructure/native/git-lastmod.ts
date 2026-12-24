import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * Parses `git log --format=__COMMIT__%cI --name-only` output into a map of
 * vault-relative file paths -> most recent commit timestamp, ONLY for files
 * with >= 2 commits (i.e. genuinely edited after their initial import/creation).
 *
 * This prevents fresh clones or bulk migrations from overwriting historical
 * `<lastmod>` dates with the initial import commit timestamp.
 */
export function parseGitLastModifiedOutput(stdout: string): Map<string, Date> {
  const latestByPath = new Map<string, Date>();
  const commitCountByPath = new Map<string, number>();

  let currentDate: Date | null = null;
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('__COMMIT__')) {
      const iso = line.slice('__COMMIT__'.length).trim();
      const parsed = new Date(iso);
      currentDate = Number.isNaN(parsed.getTime()) ? null : parsed;
      continue;
    }
    if (!currentDate) continue;
    const normalizedPath = line.replace(/\\/g, '/').replace(/^\/+/, '');
    const count = (commitCountByPath.get(normalizedPath) ?? 0) + 1;
    commitCountByPath.set(normalizedPath, count);
    if (!latestByPath.has(normalizedPath)) {
      latestByPath.set(normalizedPath, currentDate);
    }
  }

  const modifiedAfterCreation = new Map<string, Date>();
  for (const [filePath, count] of commitCountByPath.entries()) {
    if (count >= 2) {
      const latest = latestByPath.get(filePath);
      if (latest) {
        modifiedAfterCreation.set(filePath, latest);
      }
    }
  }
  return modifiedAfterCreation;
}

export async function collectGitLastModifiedMap({
  vaultPath,
}: {
  vaultPath: string;
}): Promise<Map<string, Date>> {
  try {
    const { stdout } = await execFileAsync(
      'git',
      ['-C', vaultPath, 'log', '--relative', '--format=__COMMIT__%cI', '--name-only', '--', '*.md'],
      { maxBuffer: 16 * 1024 * 1024 }
    );
    return parseGitLastModifiedOutput(stdout);
  } catch {
    return new Map();
  }
}
