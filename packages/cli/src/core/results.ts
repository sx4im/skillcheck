import { readdir } from 'node:fs/promises';
import path from 'node:path';

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

// The static leaderboard and rot command must group the same versions.
export function resultKey(result: {
  skill: { name: string; commit_hash: string };
  config: { difficulty?: string };
}): string {
  return `${slugify(result.skill.name)}:${result.skill.commit_hash}:${result.config.difficulty ?? 'standard'}`;
}

export function resultId(name: string, file: string, counts: Map<string, number>): string {
  // Leave room for a suffix and generated page assets on 255-byte filesystems.
  const slug = `${slugify(name)}-${slugify(path.dirname(file))}-${slugify(path.basename(file, '.json'))}`.slice(0, 240);
  const index = (counts.get(slug) ?? 0) + 1;
  counts.set(slug, index);
  // Preserve existing URLs. A tilde cannot occur in a slug, even in a file called "draft~2".
  return index === 1 ? slug : `${slug}~${index}`;
}

export async function listJsonFiles(dir: string): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }
    throw error;
  }

  const files = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        return listJsonFiles(fullPath);
      }
      return entry.isFile() && entry.name.endsWith('.json') ? [fullPath] : [];
    })
  );
  // Filesystem enumeration order must not change which report gets the unsuffixed ID.
  return files.flat().sort();
}
