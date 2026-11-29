import { cloudApiUrl, cloudWebUrl, saveUserConfig, verifyCloudKey, type SkillcheckUserConfig } from '../config.js';
import { singleLine } from '../core/security/output.js';
import { findWorkspaceSkills } from '../discovery.js';
import { probeLocalLlm } from '../local-llm.js';
import { verifyProviderKey, PROVIDER_NAMES } from '../providers/providers.js';
import type { ProviderType } from '../providers/types.js';
import { printBanner } from '../ui/banner.js';
import { selectSkillPath } from '../ui/picker.js';
import {
  printSetupIntro, printKeyChecking, printKeyVerified, printKeyRejected, printKeyUnreachable,
  printKeyPromptHint, promptSecret, promptText, selectEffort, selectMenuOption
} from '../ui/prompts.js';
import { paint } from '../ui/theme.js';

export async function runSetup(current: SkillcheckUserConfig): Promise<void> {
  printBanner();

  // Non-blocking micro-probe for running local LLMs (Ollama, LM Studio, vLLM)
  const localLlm = await probeLocalLlm(120);

  const modeOptions = [
    { key: '1', name: 'Skillcheck Cloud (Hosted)', value: 'hosted', blurb: 'recommended — free 10 checks' },
    { key: '2', name: 'Bring Your Own Key (BYOK)', value: 'byok', blurb: 'OpenAI, Anthropic, Gemini, Groq, Mistral, OpenRouter, NIM' }
  ];

  if (localLlm && localLlm.models.length > 0) {
    modeOptions.unshift({
      key: '0',
      name: `Local ${localLlm.name.toUpperCase()} (Detected on ${localLlm.baseUrl})`,
      value: 'local',
      blurb: `offline & free — ${localLlm.models.length} models installed`
    });
  }

  const mode = await selectMenuOption(
    'How do you want to connect to models?',
    'Hosted mode is free & ready in 30 seconds. Bring Your Own Key uses your provider key directly.',
    modeOptions
  );

  if (mode === 'local' && localLlm) {
    const modelOptions = localLlm.models.slice(0, 30).map((m, idx) => ({
      key: String(idx + 1),
      name: m,
      value: m
    }));

    const selectedModel =
      localLlm.suggestedModel ??
      (await selectMenuOption(
        `Select Local Model (${localLlm.name.toUpperCase()})`,
        'Choose which locally installed model to evaluate with',
        modelOptions
      ));

    const savedPath = saveUserConfig({
      ...current,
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

  if (mode === 'hosted') {
    const apiUrl = cloudApiUrl();
    const webUrl = cloudWebUrl();
    printSetupIntro(webUrl);

    for (;;) {
      const keyInput = await promptSecret('Paste your Skillcheck API key: ');
      if (!keyInput) {
        printKeyPromptHint(webUrl);
        continue;
      }

      printKeyChecking();
      const check = await verifyCloudKey(apiUrl, keyInput);

      if (check.valid) {
        const savedPath = saveUserConfig({ ...current, apiUrl, token: keyInput, provider: 'cloud' });
        printKeyVerified(check, savedPath);
        return;
      }

      if (check.reachable) {
        printKeyRejected(check.message ?? 'The key was not accepted.', webUrl);
      } else {
        printKeyUnreachable(check.message ?? 'Network error.');
      }
    }
  } else {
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

      if (check.valid && check.models.length > 0) {
        console.log('verified.');
        const modelOptions = check.models.slice(0, 30).map((m, idx) => ({
          key: String(idx + 1),
          name: m.id,
          value: m.id
        }));

        const selectedModel = await selectMenuOption(
          `Select Model (${providerName})`,
          'This model will be used for generator, runner, and grader roles (can be overridden via env)',
          modelOptions
        );

        const savedPath = saveUserConfig({
          ...current,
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
