import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { ValidationError } from '../errors.js';

const CONVENTIONAL_SKILL_FILES = ['SKILL.md', 'AGENTS.md', 'CLAUDE.md', '.cursorrules'];
export const isMarkdownFile = (filePath: string): boolean => {
  const base = path.basename(filePath);
  if (base === '.cursorrules') {
    return true;
  }
  const ext = path.extname(filePath).toLowerCase();
  return ext === '.md' || ext === '.mdc';
};

export function supportedSkillFilesText(): string {
  return `a Markdown (.md, .mdc) or .cursorrules file (e.g. ${CONVENTIONAL_SKILL_FILES.join(', ')}), or a folder containing one`;
}

export async function directoryHasMarkdown(dirPath: string): Promise<boolean> {
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    return entries.some((entry) => entry.isFile() && isMarkdownFile(entry.name));
  } catch {
    return false;
  }
}

export async function validateSkillInput(inputPath: string): Promise<string> {
  try {
    const resolved = path.resolve(inputPath);
    const stats = await stat(resolved);
    if (stats.isDirectory()) {
      if (await directoryHasMarkdown(resolved)) {
        return inputPath;
      }
      throw new ValidationError(`That folder has no supported skill file (.md, .mdc, .cursorrules). Skillcheck only checks Markdown (.md, .mdc) and .cursorrules files — open a folder that contains one, or pick a file directly.`);
    }
    if (stats.isFile()) {
      if (isMarkdownFile(resolved)) {
        return inputPath;
      }
      throw new ValidationError(`Skillcheck only checks Markdown (.md, .mdc) and .cursorrules files. "${path.basename(resolved)}" is not a supported file.`);
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      throw new ValidationError(`This path does not exist. Please give me ${supportedSkillFilesText()}.`);
    }
    throw error;
  }

  throw new ValidationError(`Please give me ${supportedSkillFilesText()}.`);
}
