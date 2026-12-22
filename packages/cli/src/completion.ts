export type ShellType = 'bash' | 'zsh' | 'fish';

const COMMANDS = [
  { name: 'check', desc: 'A/B check an agent skill against an unprompted baseline' },
  { name: 'compose', desc: 'Measure the effect of adding a skill to a stack' },
  { name: 'route', desc: 'Measure skill discovery and false triggers' },
  { name: 'audit', desc: 'Scan a skill and export SARIF' },
  { name: 'fix', desc: 'Preview or apply a skill repair' },
  { name: 'doctor', desc: 'Diagnose the CLI and model connection' },
  { name: 'watch', desc: 'Hot-reload and re-evaluate a skill automatically on save' },
  { name: 'demo', desc: 'Score an offline example without a provider key' },
  { name: 'matrix', desc: 'Benchmark a skill across multiple models side-by-side' },
  { name: 'compare', desc: 'Compare runner models on the same tasks (alias for matrix)' },
  { name: 'completion', desc: 'Generate a Bash, Zsh or Fish completion script' },
  { name: 'hook', desc: 'Install or execute the git pre-commit regression guard' },
  { name: 'setup', desc: 'Connect your own model provider' },
  { name: 'logout', desc: 'Remove saved API keys and provider configurations' },
  { name: 'eval', desc: 'Full evaluation emitting machine-readable JSON' },
  { name: 'verify', desc: 'Rerun a saved check or earn a README badge' },
  { name: 'corpus', desc: 'Batch-check every skill declared in a corpus manifest' },
  { name: 'rot', desc: 'Re-score saved benchmark results against the current model' },
  { name: 'help', desc: 'Show general help or command-specific usage' },
  { name: 'version', desc: 'Print installed version' }
];

const GLOBAL_OPTIONS = [
  '--tasks',
  '--task-suite',
  '--max-file-bytes',
  '--allow-external-symlinks',
  '--strict',
  '--inspect',
  '--resume',
  '--sample',
  '--badge',
  '--difficulty',
  '--domain',
  '--with',
  '--against',
  '--queries',
  '--format',
  '--dynamic',
  '--compare-isolated',
  '--dry-run',
  '--write',
  '--recheck',
  '--ping',
  '--markdown',
  '--fail-on',
  '--trials',
  '--concurrency',
  '--runner',
  '--grader',
  '--generator',
  '--models',
  '--output',
  '--explain',
  '--clipboard',
  '--json',
  '--help',
  '--version'
];

export function detectShell(envShell = process.env.SHELL ?? ''): ShellType {
  const lower = envShell.toLowerCase();
  if (lower.includes('zsh')) return 'zsh';
  if (lower.includes('fish')) return 'fish';
  return 'bash';
}

function generateBashCompletion(): string {
  const cmdNames = COMMANDS.map((c) => c.name).join(' ');
  const optNames = GLOBAL_OPTIONS.join(' ');

  return `#!/usr/bin/env bash
# Skillcheck Bash completion script
_skillcheck_completions() {
  local cur candidate
  COMPREPLY=()
  cur="\${COMP_WORDS[COMP_CWORD]}"

  local commands="${cmdNames}"
  local options="${optNames}"

  if [[ "\${cur}" == -* ]]; then
    COMPREPLY=( $(compgen -W "\${options}" -- "\${cur}") )
    return 0
  fi

  if [[ \${COMP_CWORD} -eq 1 ]]; then
    COMPREPLY=( $(compgen -W "\${commands}" -- "\${cur}") )
    return 0
  fi

  # Read one candidate at a time so spaces in project paths survive.
  while IFS= read -r candidate; do
    if [[ -d "$candidate" || "$candidate" == *.md || "$candidate" == *.mdc || "\${candidate##*/}" == .cursorrules ]]; then
      COMPREPLY+=("$candidate")
    fi
  done < <(compgen -f -- "\${cur}")
}
complete -o filenames -F _skillcheck_completions skillcheck
`;
}

// Both shells interpret expansions inside double quotes. Escape backslashes
// in the same pass so a literal one cannot change the next character.
function quoteDescription(text: string): string {
  return '"' + text.replace(/[\\$"`]/g, '\\$&') + '"';
}

function generateZshCompletion(): string {
  const cmdEntries = COMMANDS.map(c => quoteDescription(`${c.name}:${c.desc}`)).join('\n    ');
  const optEntries = GLOBAL_OPTIONS.map((o) => `'${o}[${o.slice(2)} option]'`).join('\n    ');

  return `#compdef skillcheck
# Skillcheck Zsh completion script

_skillcheck() {
  local -a commands
  commands=(
    ${cmdEntries}
  )

  local -a options
  options=(
    ${optEntries}
  )

  _arguments -C \\
    '1: :->command' \\
    '*: :->args' && return 0

  case $state in
    command)
      _describe -t commands 'skillcheck commands' commands
      ;;
    args)
      _arguments \\
        $options \\
        '*:file:_files -g "(*.md|*.mdc|.cursorrules)(-.)"'
      ;;
  esac
}

_skillcheck "$@"
`;
}

function generateFishCompletion(): string {
  const lines: string[] = [
    '# Skillcheck Fish completion script',
    'complete -c skillcheck -f'
  ];

  for (const cmd of COMMANDS) {
    lines.push(`complete -c skillcheck -n "__fish_use_subcommand" -a "${cmd.name}" -d ${quoteDescription(cmd.desc)}`);
  }

  for (const opt of GLOBAL_OPTIONS) {
    lines.push(`complete -c skillcheck -l "${opt.slice(2)}"`);
  }

  lines.push('complete -c skillcheck -a "(__fish_complete_suffix .md .mdc .cursorrules)"');
  return lines.join('\n') + '\n';
}

export function generateCompletionScript(shell: ShellType): string {
  if (shell === 'zsh') return generateZshCompletion();
  if (shell === 'fish') return generateFishCompletion();
  return generateBashCompletion();
}
