export default {
  "skill": {
    "name": "brand-guidelines",
    "source": "https://github.com/anthropics/skills/blob/c82f95bc9d46711013adb11f692bcd915f559ce0/skills/brand-guidelines/SKILL.md",
    "format": "SKILL.md",
    "commit_hash": "1120b3769e2985cefb3d25be981b1f914abeba57ae079b83c20c666c164fa9fe",
    "domain": "Anthropic brand colors and typography",
    "tool_dependent": false
  },
  "config": {
    "runner_model": "claude-haiku-5-5",
    "grader_model": "deterministic",
    "generator_model": "fixed-suite",
    "trials": 3,
    "tasks": 6,
    "temperature": null,
    "mode": "forced",
    "difficulty": "standard"
  },
  "result": {
    "effect_pp": 27.78,
    "mean_effect_pp": 27.72,
    "satisfaction": 77.7,
    "ci_pp": [
      11.11,
      50
    ],
    "verdict": "helps",
    "with_skill_pass": 1,
    "no_skill_pass": 0.7222,
    "token_overhead": 865,
    "value_per_1k_tokens": 32.12,
    "low_sample": false
  },
  "low_sample": false,
  "tasks": [
    {
      "id": "text",
      "prompt": "I am building a light slide in the Anthropic brand. Return only the six-digit CSS hex code (including #) for primary dark text.",
      "criterion_type": "deterministic",
      "criterion": "regex:^\\s*#141413\\s*$",
      "with_skill_pass_rate": 1,
      "no_skill_pass_rate": 1
    },
    {
      "id": "title",
      "prompt": "Which preferred font family should I use for a 36pt title in an Anthropic brand presentation? Return only the family name.",
      "criterion_type": "deterministic",
      "criterion": "regex:^\\s*[Pp]oppins\\s*$",
      "with_skill_pass_rate": 1,
      "no_skill_pass_rate": 0
    },
    {
      "id": "highlight",
      "prompt": "Our Anthropic-themed chart needs the secondary blue accent. Return only its six-digit CSS hex code (including #).",
      "criterion_type": "deterministic",
      "criterion": "regex:^\\s*#6[aA]9[bB][cC][cC]\\s*$",
      "with_skill_pass_rate": 1,
      "no_skill_pass_rate": 0.6666666666666666
    },
    {
      "id": "paper",
      "prompt": "I need the primary light background for an Anthropic slide. Return only the six-digit CSS hex code (including #).",
      "criterion_type": "deterministic",
      "criterion": "regex:^\\s*#[fF][aA][fF]9[fF]5\\s*$",
      "with_skill_pass_rate": 1,
      "no_skill_pass_rate": 1
    },
    {
      "id": "fallback",
      "prompt": "A machine lacks the preferred body typeface for Anthropic branded slides. Return only the specified fallback font family name for body copy.",
      "criterion_type": "deterministic",
      "criterion": "regex:^\\s*[Gg]eorgia\\s*$",
      "with_skill_pass_rate": 1,
      "no_skill_pass_rate": 0.6666666666666666
    },
    {
      "id": "accent",
      "prompt": "Use the Anthropic brand palette for a call to action. Return only the primary orange accent as a six-digit CSS hex code (including #).",
      "criterion_type": "deterministic",
      "criterion": "regex:^\\s*#[dD]97757\\s*$",
      "with_skill_pass_rate": 1,
      "no_skill_pass_rate": 1
    }
  ],
  "explain": {
    "tasks": [
      {
        "id": "text",
        "prompt": "I am building a light slide in the Anthropic brand. Return only the six-digit CSS hex code (including #) for primary dark text.",
        "criterion": "regex:^\\s*#141413\\s*$",
        "with_skill_pass_rate": 1,
        "no_skill_pass_rate": 1,
        "delta_pp": 0,
        "label": "no change",
        "example_with": {
          "output": "#141413",
          "pass": true
        },
        "example_without": {
          "output": "#141413",
          "pass": true
        }
      },
      {
        "id": "title",
        "prompt": "Which preferred font family should I use for a 36pt title in an Anthropic brand presentation? Return only the family name.",
        "criterion": "regex:^\\s*[Pp]oppins\\s*$",
        "with_skill_pass_rate": 1,
        "no_skill_pass_rate": 0,
        "delta_pp": 100,
        "label": "helped",
        "example_with": {
          "output": "Poppins",
          "pass": true
        },
        "example_without": {
          "output": "Tiempos",
          "pass": false
        }
      },
      {
        "id": "highlight",
        "prompt": "Our Anthropic-themed chart needs the secondary blue accent. Return only its six-digit CSS hex code (including #).",
        "criterion": "regex:^\\s*#6[aA]9[bB][cC][cC]\\s*$",
        "with_skill_pass_rate": 1,
        "no_skill_pass_rate": 0.6667,
        "delta_pp": 33.3,
        "label": "helped",
        "example_with": {
          "output": "#6a9bcc",
          "pass": true
        },
        "example_without": {
          "output": "I can't read your project files, and I don't have a verified brand palette for this, so I can't give you a reliable hex code. If you paste the palette or the relevant config/theme file here, I'll pull out the secondary blue accent.",
          "pass": false
        }
      },
      {
        "id": "paper",
        "prompt": "I need the primary light background for an Anthropic slide. Return only the six-digit CSS hex code (including #).",
        "criterion": "regex:^\\s*#[fF][aA][fF]9[fF]5\\s*$",
        "with_skill_pass_rate": 1,
        "no_skill_pass_rate": 1,
        "delta_pp": 0,
        "label": "no change",
        "example_with": {
          "output": "#faf9f5",
          "pass": true
        },
        "example_without": {
          "output": "#FAF9F5",
          "pass": true
        }
      },
      {
        "id": "fallback",
        "prompt": "A machine lacks the preferred body typeface for Anthropic branded slides. Return only the specified fallback font family name for body copy.",
        "criterion": "regex:^\\s*[Gg]eorgia\\s*$",
        "with_skill_pass_rate": 1,
        "no_skill_pass_rate": 0.6667,
        "delta_pp": 33.3,
        "label": "helped",
        "example_with": {
          "output": "Georgia",
          "pass": true
        },
        "example_without": {
          "output": "Lora",
          "pass": false
        }
      },
      {
        "id": "accent",
        "prompt": "Use the Anthropic brand palette for a call to action. Return only the primary orange accent as a six-digit CSS hex code (including #).",
        "criterion": "regex:^\\s*#[dD]97757\\s*$",
        "with_skill_pass_rate": 1,
        "no_skill_pass_rate": 1,
        "delta_pp": 0,
        "label": "no change",
        "example_with": {
          "output": "#d97757",
          "pass": true
        },
        "example_without": {
          "output": "#D97757",
          "pass": true
        }
      }
    ]
  },
  "reproducibility": {
    "task_suite_path": "suites/brand-guidelines.json",
    "transcript_hashes": [
      "sha256:94fb80751f016c47d3c1b9a9b8760643f329e0208c2cb9021c34cb649947123f",
      "sha256:d3a8fc246e789b82216dc9a9bd3c828ebce1175e5e9f83c1bc41af93c3e9cb3a",
      "sha256:f48cca58397bf5b951ef6038bb5786076518e875222e415195b63ab59cdf1923",
      "sha256:84d0163a0aa5c7ed9adff58c953e58afd1fbca473c2b2b3c0569922b9ccf0ab7",
      "sha256:042b301634050ddd7ecd1eebce8018a7ba739e6339693c377e5acd5d55f19d59",
      "sha256:0b99e1e5c51a08bf72a16b2bb46f94e61a7d5675599c28961ff17fb99a4b1fa0",
      "sha256:eded9e011bed47c18f892ff85e8c74ab536c2412f349e16527a1784b5aea0f5d",
      "sha256:1c4c4ad681f5800db6af2ca4a407864dc4ec1bdfdd5838cf4b8e908cadb81ee1",
      "sha256:beb176d8db056166df54b4be59f84c80a9d61c4e1d061f7ef2a1e7cda51c5127",
      "sha256:2536635602f12248bf52f49fa4afc9254b24447ca4596a46167af394e6749975",
      "sha256:31d5abcd434cf556ba936d8d49c67b9c36a00c069d9dfaf1bd047aafe0e5a17f",
      "sha256:140a9a2e69296e9dfa19bab582ad7d58288229842a734890d989c04ae6a48faa",
      "sha256:a97bd7b3ef7d1c6b904dd6c00f4bcbbd087fd999646b6fa8aa21f233b9242fa7",
      "sha256:259da33f4d5e1827771003e72d23a45a70dd07c71663dd65036dc2672ba00373",
      "sha256:138d2409c7ed8fd450548fefb9e8f7938353dfdd4c1642941abdb89acd89eba0",
      "sha256:4f652c578eec70e9915da1c57f767a75103d41ab2c7f7a435239e00079f585f8",
      "sha256:18e8957808ef2abff7e6923faa03b610223e95b9b2f17c87300e8158e1f62672",
      "sha256:c88701c42504f000c2dfe1e13fc2044bd2f016101a26ac7f9785992c6406a95e",
      "sha256:86d91f922bfb1edbcd702124a2e4444456e9a43e8ee7856bf6b25dd89d4970f0",
      "sha256:31d12a75351c3495056958ec947d7646b0ac258a2c804e924a91627a0e531972",
      "sha256:e38858c5f6556be6af33cc582659147e3970dbb7944ab39bc4b1a8f14e23dddf",
      "sha256:126fd76fa217512ff440a3ee9709492bd59ee65a68ab738b1518f36bb9c02318",
      "sha256:81077aa816759390b9b99608a24f491a380788435fb069a3ef2613d0090df993",
      "sha256:2024d2f60b3f093aed126e1bc90c09fdbb8027d84db96c3a5e1c8e1088b738f7",
      "sha256:ef24df8fbb0c4c9be3e31d2584117b0c53cb3b1ecc4f3f1babe2ed0cd6247b0d",
      "sha256:fae9d285d138f3e497bde26fcd8da9db947ff9585f0ce7a8d7ce4e9885ab0da4",
      "sha256:a57aebf6d638b7335bca89317347e28490c3b5892d97050b9f20664d668eca58",
      "sha256:837999da9f70216297d658588d192a68096c3c6fef88413a37f9f44530bd9f44",
      "sha256:79bcce1936eb2979dbc419abdc2ad029bce17c99c06009cb3d1e8f086e5c88f6",
      "sha256:06accb808caf637a4ea292f66473bfc50a638a67621f0524c508cd1a54748763",
      "sha256:0886fdf0d689889d9a9a4d5498e0aa4c29767630af77d9cb4f8166eb4ae9ca52",
      "sha256:beb0601639aab1b4243ae66175ff8d56ad006518f1e4724d9b81fd06e72c31b5",
      "sha256:793849687af0623a39b03902e54f3aba45150e5e2af37d9edcd42c7cca60be4b",
      "sha256:5456f687fa9b3fa9d13f665a3aea2074071e9acf815e0ca1d278fb71005adb0b",
      "sha256:d1bcdc899e84b374ad88a6285f8c8002f7fd328ba93307cbc679d68d670df754",
      "sha256:0af9a6cd4b946dffff665b685438a7cb5bc2fbe66f11d7dc0bf269739d89ada2"
    ],
    "runner": "2.1.353 (Claude Code)",
    "base_prompt": "Answer the given question directly.",
    "answers": [
      {
        "id": "text",
        "trial": 1,
        "arm": "with_skill",
        "output": "#141413",
        "prompt_tokens": 1561
      },
      {
        "id": "text",
        "trial": 1,
        "arm": "no_skill",
        "output": "#141413",
        "prompt_tokens": 696
      },
      {
        "id": "text",
        "trial": 2,
        "arm": "with_skill",
        "output": "#141413",
        "prompt_tokens": 1561
      },
      {
        "id": "text",
        "trial": 2,
        "arm": "no_skill",
        "output": "#141413",
        "prompt_tokens": 696
      },
      {
        "id": "text",
        "trial": 3,
        "arm": "with_skill",
        "output": "#141413",
        "prompt_tokens": 1561
      },
      {
        "id": "text",
        "trial": 3,
        "arm": "no_skill",
        "output": "#141413",
        "prompt_tokens": 696
      },
      {
        "id": "title",
        "trial": 1,
        "arm": "with_skill",
        "output": "Poppins",
        "prompt_tokens": 1556
      },
      {
        "id": "title",
        "trial": 1,
        "arm": "no_skill",
        "output": "Tiempos",
        "prompt_tokens": 691
      },
      {
        "id": "title",
        "trial": 2,
        "arm": "with_skill",
        "output": "Poppins",
        "prompt_tokens": 1556
      },
      {
        "id": "title",
        "trial": 2,
        "arm": "no_skill",
        "output": "Tiempos Headline",
        "prompt_tokens": 691
      },
      {
        "id": "title",
        "trial": 3,
        "arm": "with_skill",
        "output": "Poppins",
        "prompt_tokens": 1556
      },
      {
        "id": "title",
        "trial": 3,
        "arm": "no_skill",
        "output": "Tiempos Headline",
        "prompt_tokens": 691
      },
      {
        "id": "highlight",
        "trial": 1,
        "arm": "with_skill",
        "output": "#6a9bcc",
        "prompt_tokens": 1560
      },
      {
        "id": "highlight",
        "trial": 1,
        "arm": "no_skill",
        "output": "I can't read your project files, and I don't have a verified brand palette for this, so I can't give you a reliable hex code. If you paste the palette or the relevant config/theme file here, I'll pull out the secondary blue accent.",
        "prompt_tokens": 695
      },
      {
        "id": "highlight",
        "trial": 2,
        "arm": "with_skill",
        "output": "#6a9bcc",
        "prompt_tokens": 1560
      },
      {
        "id": "highlight",
        "trial": 2,
        "arm": "no_skill",
        "output": "#6a9bcc",
        "prompt_tokens": 695
      },
      {
        "id": "highlight",
        "trial": 3,
        "arm": "with_skill",
        "output": "#6a9bcc",
        "prompt_tokens": 1560
      },
      {
        "id": "highlight",
        "trial": 3,
        "arm": "no_skill",
        "output": "#6A9BCC",
        "prompt_tokens": 695
      },
      {
        "id": "paper",
        "trial": 1,
        "arm": "with_skill",
        "output": "#faf9f5",
        "prompt_tokens": 1554
      },
      {
        "id": "paper",
        "trial": 1,
        "arm": "no_skill",
        "output": "#FAF9F5",
        "prompt_tokens": 689
      },
      {
        "id": "paper",
        "trial": 2,
        "arm": "with_skill",
        "output": "#faf9f5",
        "prompt_tokens": 1554
      },
      {
        "id": "paper",
        "trial": 2,
        "arm": "no_skill",
        "output": "#FAF9F5",
        "prompt_tokens": 689
      },
      {
        "id": "paper",
        "trial": 3,
        "arm": "with_skill",
        "output": "#faf9f5",
        "prompt_tokens": 1554
      },
      {
        "id": "paper",
        "trial": 3,
        "arm": "no_skill",
        "output": "#faf9f5",
        "prompt_tokens": 689
      },
      {
        "id": "fallback",
        "trial": 1,
        "arm": "with_skill",
        "output": "Georgia",
        "prompt_tokens": 1561
      },
      {
        "id": "fallback",
        "trial": 1,
        "arm": "no_skill",
        "output": "Georgia",
        "prompt_tokens": 696
      },
      {
        "id": "fallback",
        "trial": 2,
        "arm": "with_skill",
        "output": "Georgia",
        "prompt_tokens": 1561
      },
      {
        "id": "fallback",
        "trial": 2,
        "arm": "no_skill",
        "output": "Georgia",
        "prompt_tokens": 696
      },
      {
        "id": "fallback",
        "trial": 3,
        "arm": "with_skill",
        "output": "Georgia",
        "prompt_tokens": 1561
      },
      {
        "id": "fallback",
        "trial": 3,
        "arm": "no_skill",
        "output": "Lora",
        "prompt_tokens": 696
      },
      {
        "id": "accent",
        "trial": 1,
        "arm": "with_skill",
        "output": "#d97757",
        "prompt_tokens": 1563
      },
      {
        "id": "accent",
        "trial": 1,
        "arm": "no_skill",
        "output": "#D97757",
        "prompt_tokens": 698
      },
      {
        "id": "accent",
        "trial": 2,
        "arm": "with_skill",
        "output": "#d97757",
        "prompt_tokens": 1563
      },
      {
        "id": "accent",
        "trial": 2,
        "arm": "no_skill",
        "output": "#D97757",
        "prompt_tokens": 698
      },
      {
        "id": "accent",
        "trial": 3,
        "arm": "with_skill",
        "output": "#d97757",
        "prompt_tokens": 1563
      },
      {
        "id": "accent",
        "trial": 3,
        "arm": "no_skill",
        "output": "#D97757",
        "prompt_tokens": 698
      }
    ]
  },
  "history": [
    {
      "runner_model": "claude-haiku-5-5",
      "run_date": "2026-12-19",
      "effect_pp": 27.78,
      "verdict": "helps"
    }
  ],
  "run_date": "2026-12-19"
};
