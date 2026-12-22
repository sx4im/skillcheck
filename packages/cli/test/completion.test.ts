import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { generateCompletionScript, detectShell } from '../src/completion.js';

describe('shell completions generator', () => {
  it('detects shell from environment path', () => {
    expect(detectShell('/bin/bash')).toBe('bash');
    expect(detectShell('/usr/bin/zsh')).toBe('zsh');
    expect(detectShell('/opt/homebrew/bin/fish')).toBe('fish');
    expect(detectShell('')).toBe('bash');
  });

  it('generates valid Bash completion script with all commands and flags', () => {
    const script = generateCompletionScript('bash');
    expect(script).toContain('_skillcheck_completions()');
    expect(script).toContain('complete -o filenames -F _skillcheck_completions skillcheck');
    expect(script).toContain('check');
    expect(script).toContain('demo');
    expect(script).toContain('matrix');
    expect(script).toContain('--tasks');
    expect(script).toContain('--clipboard');
  });

  it('generates valid Zsh completion script with command descriptions', () => {
    const script = generateCompletionScript('zsh');
    expect(script).toContain('#compdef skillcheck');
    expect(script).toContain('_arguments');
    expect(script).toContain('check:');
    expect(script).toContain('demo:');
    expect(script).toContain('--clipboard');
  });

  it('generates valid Fish completion script', () => {
    const script = generateCompletionScript('fish');
    expect(script).toContain('complete -c skillcheck');
    expect(script).toContain('check');
    expect(script).toContain('demo');
    expect(script).toContain('-l "clipboard"');
  });

  it('includes the secondary commands and supported file formats in every shell', () => {
    for (const shell of ['bash', 'zsh', 'fish'] as const) {
      const script = generateCompletionScript(shell);
      expect(script).toContain('watch');
      expect(script).toContain('hook');
      expect(script).toContain('compare');
      expect(script).toContain('completion');
      expect(script).toContain('.mdc');
      expect(script).toContain('.cursorrules');
    }
  });

  it.skipIf(process.platform === 'win32')('preserves spaces in Bash filename suggestions', () => {
    const output = execFileSync('bash', ['--noprofile', '--norc'], {
      input: generateCompletionScript('bash') + `
        compgen() { printf '%s\\n' 'My skill.md' 'Cursor rule.mdc' '.cursorrules' 'unrelated.txt'; }
        COMP_WORDS=(skillcheck check '')
        COMP_CWORD=2
        _skillcheck_completions
        printf '%s\\n' "\${COMPREPLY[@]}"
      `,
      encoding: 'utf8'
    });
    expect(output.trim().split('\n')).toEqual(['My skill.md', 'Cursor rule.mdc', '.cursorrules']);
  });

  it('suggests --domain in Bash, Zsh and Fish', () => {
    expect(generateCompletionScript('bash')).toContain('--domain');
    expect(generateCompletionScript('zsh')).toContain('--domain');
    expect(generateCompletionScript('fish')).toContain('-l "domain"');
  });
});
