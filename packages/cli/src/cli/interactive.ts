import { saveUserConfig } from '../config.js';
import { singleLine } from '../core/security/output.js';
import { findWorkspaceSkills } from '../discovery.js';
import { ConfigError } from '../errors.js';
import { probeLocalLlm } from '../local-llm.js';
import { verifyProviderKey, PROVIDER_NAMES } from '../providers/providers.js';
import type { ProviderType } from '../providers/types.js';
import { printBanner } from '../ui/banner.js';
import { selectSkillPath } from '../ui/picker.js';
import {
  printKeyChecking, promptSecret, promptText, selectEffort, selectMenuOption
} from '../ui/prompts.js';
import { paint } from '../ui/theme.js';

export async function runSetup(): Promise<void> {
  printBanner();

  // Non-blocking micro-probe for running local LLMs (Ollama, LM Studio, vLLM)
  const localLlm = await probeLocalLlm(120);

  const modeOptions = [
    { key: '1', name: 'Bring Your Own Key (BYOK)', value: 'byok', blurb: 'OpenAI, Anthropic, Gemini, Groq, Mistral, OpenRouter, NIM' }
  ];

  if (localLlm && localLlm.models.length > 0) {
    modeOptions.unshift({
      key: '0',
      name: `Local ${localLlm.name.toUpperCase()} (Detected on ${localLlm.baseUrl})`,
      value: 'local',
      blurb: `offline & free — ${localLlm.models.length} models installed`
    });
  }

  const mode = localLlm?.models.length
    ? await selectMenuOption('How do you want to connect to models?', 'Use a local model or connect directly to your provider.', modeOptions)
    : 'byok';

  if (mode === 'local' && localLlm) {
    const modelOptions = [...localLlm.models].sort((a, b) => a.localeCompare(b, 'en')).map((m, idx) => ({
      key: String(idx + 1),
      name: m,
      value: m
    }));

    const selectedModel =
      localLlm.suggestedModel ??
      (await selectMenuOption(
        `Select Local Model (${localLlm.name.toUpperCase()})`,
        'Choose which locally installed model to evaluate with',
        modelOptions,
        { searchable: true }
      ));

    const savedPath = saveUserConfig({
      provider: 'openai',
      providerKey: 'local',
      providerBaseUrl: localLlm.baseUrl,
      generatorModel: selectedModel,
      runnerModel: selectedModel,
      graderModel: selectedModel
    });

    console.log(`✓ You're all set with Local ${localLlm.name.toUpperCase()}! Model: ${singleLine(selectedModel)}`);
    console.log(`Config saved to ${singleLine(savedPath)}\n`);
    return;
  }

  const provider = await selectMenuOption<ProviderType>(
    'Select Provider',
    'Choose the LLM provider you hold an API key for',
    [
      { key: '1', name: 'OpenAI', value: 'openai' },
      { key: '2', name: 'Anthropic', value: 'anthropic' },
      { key: '3', name: 'Google Gemini', value: 'gemini' },
      { key: '4', name: 'Groq', value: 'groq' },
      { key: '5', name: 'Mistral AI', value: 'mistral' },
      { key: '6', name: 'OpenRouter', value: 'openrouter' },
      { key: '7', name: 'NVIDIA NIM', value: 'nvidia' }
    ]
  );

  const providerName = PROVIDER_NAMES[provider];

  for (;;) {
    const apiKey = await promptSecret(`Paste your ${providerName} API key: `);
    if (!apiKey) {
      continue;
    }

    printKeyChecking();
    const check = await verifyProviderKey(provider, apiKey);

    if (check.valid) {
      if (check.models.length === 0) {
        console.log('verified.');
        throw new ConfigError(`${providerName} returned no models for this key. Check its model access and run setup again.`);
      }
      console.log(`verified. ${check.models.length} models available.`);
      const modelOptions = check.models.map((m, idx) => ({
        key: String(idx + 1),
        name: m.id,
        value: m.id
      }));

      const selectedModel = await selectMenuOption(
        `Select Model (${providerName})`,
        provider === 'openrouter'
          ? 'Models sorted by ID. Press / and search :free to find free variants.'
          : 'Models sorted by ID. Your selection sets the generator, runner, and grader.',
        modelOptions,
        { searchable: true }
      );

      const savedPath = saveUserConfig({
        provider,
        providerKey: apiKey,
        generatorModel: selectedModel,
        runnerModel: selectedModel,
        graderModel: selectedModel
      });

      console.log(`✓ You're all set with ${providerName}! Model: ${singleLine(selectedModel)}`);
      console.log(`Key saved to ${singleLine(savedPath)}\n`);
      return;
    }

    console.log('not accepted.');
    console.log(`✗ ${check.message ?? 'The key could not be verified or list models.'}\n`);
  }
}

export async function chooseSkill() {
  let selectedPath: string;
  const workspaceSkills = await findWorkspaceSkills();
  if (workspaceSkills.length === 1 && process.stdin.isTTY) {
    const single = workspaceSkills[0]!;
    printBanner();
    console.log(`  ${paint.accent('◆')} ${paint.bold('Detected workspace skill:')} ${paint.ok(singleLine(single.relativePath))}\n`);
    const ans = (await promptText(`Check ${singleLine(single.relativePath)}? [Y/n/browse] `)).trim().toLowerCase();
    if (ans === '' || ans === 'y' || ans === 'yes') {
      selectedPath = single.path;
    } else {
      selectedPath = await selectSkillPath();
    }
  } else {
    selectedPath = await selectSkillPath();
  }

  const effort = await selectEffort();
  return { selectedPath, effort };
}
