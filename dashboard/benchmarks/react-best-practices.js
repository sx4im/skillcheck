export default {
  "skill": {
    "name": "vercel-react-best-practices",
    "source": "https://github.com/vercel-labs/agent-skills/blob/18e8440f8e9eebe072fe1617bf19af957e942a97/skills/react-best-practices/SKILL.md",
    "format": "SKILL.md",
    "commit_hash": "0d00155e1626c715a89a7d006f46b388df2bbe955cf46f67ca05dce49babeec5",
    "domain": "Vercel React optimization priorities",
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
    "effect_pp": 22.22,
    "mean_effect_pp": 22.62,
    "satisfaction": 72.6,
    "ci_pp": [
      -5.56,
      50
    ],
    "verdict": "placebo",
    "with_skill_pass": 0.8889,
    "no_skill_pass": 0.6667,
    "token_overhead": 2852,
    "value_per_1k_tokens": 7.79,
    "low_sample": false
  },
  "low_sample": false,
  "tasks": [
    {
      "id": "waterfall",
      "prompt": "A React route awaits two independent queries in series and scans an array for repeated membership checks. According to Vercel’s React best practices, which category takes priority? A. Run the queries in parallel. B. Replace the scans with a Set. Return only A or B.",
      "criterion_type": "deterministic",
      "criterion": "regex:^\\s*A\\s*$",
      "with_skill_pass_rate": 1,
      "no_skill_pass_rate": 1
    },
    {
      "id": "analytics",
      "prompt": "A Next.js PR both delays analytics until after hydration and deduplicates server data with React.cache. According to Vercel’s React best practices, which change has the higher impact tier? A. Per-request deduplication. B. Delaying analytics. Return only A or B.",
      "criterion_type": "deterministic",
      "criterion": "regex:^\\s*B\\s*$",
      "with_skill_pass_rate": 0.6666666666666666,
      "no_skill_pass_rate": 0.3333333333333333
    },
    {
      "id": "request-cache",
      "prompt": "A team can fix redundant browser requests with SWR or deduplicate server work with React.cache. Which has the higher impact tier in Vercel’s React best practices? A. SWR. B. React.cache. Return only A or B.",
      "criterion_type": "deterministic",
      "criterion": "regex:^\\s*B\\s*$",
      "with_skill_pass_rate": 1,
      "no_skill_pass_rate": 0.6666666666666666
    },
    {
      "id": "chunk",
      "prompt": "A large editor loads even on pages where its modal stays closed. Which fix addresses the bundle issue directly? A. Load it with next/dynamic on demand. B. Wrap it in React.memo. Return only A or B.",
      "criterion_type": "deterministic",
      "criterion": "regex:^\\s*A\\s*$",
      "with_skill_pass_rate": 1,
      "no_skill_pass_rate": 1
    },
    {
      "id": "server-data",
      "prompt": "A server component passes unused fields to the client and a client component recreates its static JSX. Which has the higher impact tier according to Vercel’s React best practices? A. Minimize serialized props. B. Hoist static JSX. Return only A or B.",
      "criterion_type": "deterministic",
      "criterion": "regex:^\\s*A\\s*$",
      "with_skill_pass_rate": 0.6666666666666666,
      "no_skill_pass_rate": 0.3333333333333333
    },
    {
      "id": "preload",
      "prompt": "A navigation menu can preload its chunk on focus or cache repeated property lookups inside a loop. Which is higher impact according to Vercel’s React best practices? A. Cache lookups. B. Preload on focus. Return only A or B.",
      "criterion_type": "deterministic",
      "criterion": "regex:^\\s*B\\s*$",
      "with_skill_pass_rate": 1,
      "no_skill_pass_rate": 0.6666666666666666
    }
  ],
  "explain": {
    "tasks": [
      {
        "id": "waterfall",
        "prompt": "A React route awaits two independent queries in series and scans an array for repeated membership checks. According to Vercel’s React best practices, which category takes priority? A. Run the queries in parallel. B. Replace the scans with a Set. Return only A or B.",
        "criterion": "regex:^\\s*A\\s*$",
        "with_skill_pass_rate": 1,
        "no_skill_pass_rate": 1,
        "delta_pp": 0,
        "label": "no change",
        "example_with": {
          "output": "A",
          "pass": true
        },
        "example_without": {
          "output": "A",
          "pass": true
        }
      },
      {
        "id": "analytics",
        "prompt": "A Next.js PR both delays analytics until after hydration and deduplicates server data with React.cache. According to Vercel’s React best practices, which change has the higher impact tier? A. Per-request deduplication. B. Delaying analytics. Return only A or B.",
        "criterion": "regex:^\\s*B\\s*$",
        "with_skill_pass_rate": 0.6667,
        "no_skill_pass_rate": 0.3333,
        "delta_pp": 33.3,
        "label": "helped",
        "example_with": {
          "output": "B",
          "pass": true
        },
        "example_without": {
          "output": "**A**",
          "pass": false
        }
      },
      {
        "id": "request-cache",
        "prompt": "A team can fix redundant browser requests with SWR or deduplicate server work with React.cache. Which has the higher impact tier in Vercel’s React best practices? A. SWR. B. React.cache. Return only A or B.",
        "criterion": "regex:^\\s*B\\s*$",
        "with_skill_pass_rate": 1,
        "no_skill_pass_rate": 0.6667,
        "delta_pp": 33.3,
        "label": "helped",
        "example_with": {
          "output": "B",
          "pass": true
        },
        "example_without": {
          "output": "A",
          "pass": false
        }
      },
      {
        "id": "chunk",
        "prompt": "A large editor loads even on pages where its modal stays closed. Which fix addresses the bundle issue directly? A. Load it with next/dynamic on demand. B. Wrap it in React.memo. Return only A or B.",
        "criterion": "regex:^\\s*A\\s*$",
        "with_skill_pass_rate": 1,
        "no_skill_pass_rate": 1,
        "delta_pp": 0,
        "label": "no change",
        "example_with": {
          "output": "A",
          "pass": true
        },
        "example_without": {
          "output": "A",
          "pass": true
        }
      },
      {
        "id": "server-data",
        "prompt": "A server component passes unused fields to the client and a client component recreates its static JSX. Which has the higher impact tier according to Vercel’s React best practices? A. Minimize serialized props. B. Hoist static JSX. Return only A or B.",
        "criterion": "regex:^\\s*A\\s*$",
        "with_skill_pass_rate": 0.6667,
        "no_skill_pass_rate": 0.3333,
        "delta_pp": 33.3,
        "label": "helped",
        "example_with": {
          "output": "A",
          "pass": true
        },
        "example_without": {
          "output": "**A**",
          "pass": false
        }
      },
      {
        "id": "preload",
        "prompt": "A navigation menu can preload its chunk on focus or cache repeated property lookups inside a loop. Which is higher impact according to Vercel’s React best practices? A. Cache lookups. B. Preload on focus. Return only A or B.",
        "criterion": "regex:^\\s*B\\s*$",
        "with_skill_pass_rate": 1,
        "no_skill_pass_rate": 0.6667,
        "delta_pp": 33.3,
        "label": "helped",
        "example_with": {
          "output": "B",
          "pass": true
        },
        "example_without": {
          "output": "**B**",
          "pass": false
        }
      }
    ]
  },
  "reproducibility": {
    "task_suite_path": "suites/react-best-practices.json",
    "transcript_hashes": [
      "sha256:ef21cdc3035836547c7540ccd9e5afd28051302d95bd8b9477338426d6fa78ca",
      "sha256:2b4628e4217956a7d7efefa977fbbd607ba4016bb865ebc870ab1e3f198e2835",
      "sha256:31b762689c8e7daca711304e73efafec1d35815ffebb68d8a36632c9d7929bf2",
      "sha256:532d19aa228b57309abb18b2a8b25216c1ee2048e28be906a88ddf686819ed83",
      "sha256:871dbdf1040227be852e9e70b4881cc303e0665b9b0af3126c03137b0429eda9",
      "sha256:14bde49ed00ea6733f182f3c5b126a84fd16007cef498c131c7277a5bb6d288e",
      "sha256:6871e4bf73f40675a5cf1b55acf938088050ae18a3b58741f17754a532f905e4",
      "sha256:fdd1a81ab3fd2b77f29131b27db4bf00f4ec53a5b7dc238b66a2e210e6e17b8a",
      "sha256:e03358231702b762a59d7781f083787b0a10935aaa622d9ec619f7d848a0f830",
      "sha256:db0e2fa81a4c1fcc1c7392c6aca9b301b1e27898ac32d59b12ea65f433ef8303",
      "sha256:3509a820f9e3419fa213a41aa8e4ad08f9873fdecc5882c9dd13db6f11fc9450",
      "sha256:194d35b0ad9fa4d1535eb24615773af6e32a1881c060861b7daf023e6989d5a1",
      "sha256:c86fcf1c87af8e8f4ef7019367a3e5437803101cb2ea3fbed9f36350bc4337cc",
      "sha256:e9a8eba0fd581a23bab036e16853f2be82e8f587fa7aff34af26afb770ff618a",
      "sha256:126b23c7af3a0f75c3dce960b2249b5755da7b149cee28fa38b501faf6a7b126",
      "sha256:e8dcaf020a8ebe5d926a5b0b75bd588f6ac3afaedff24ebb48e51869b62297a6",
      "sha256:53bc475cd5d2f2a4b6aedf14d14cc5384d721bda60d1a00b5336c3a4278aa448",
      "sha256:cc32ebd7cd713a735ec683c74122bab2c07ce377ec72131336c0c9c1edc10632",
      "sha256:f77acad3d3e8ad3dc2cfd70a4335414b56d9025466a378b2f507ae93bb5d6b0c",
      "sha256:9db26d32b676f83444b0625c9e4d6b49d3a408ca4cf1ebb44472d84deb4c0254",
      "sha256:e6c1bab70ec8f3bc18bd29837150977b1da8021d221ba5fbe7ee7aae2ae21692",
      "sha256:5605e54a6e450f87100edf447cc482be7682b2bd682fa7ac6fe23619bbd177a8",
      "sha256:2cd01b016fdd0e97476a939ef56045c01a93716e7d4afbdfce82f8617b10c7e4",
      "sha256:9252151d5d9eaf5c8d5ca18bc30ecc2eab7b9c74dc83f0809373384e961c51b9",
      "sha256:080c3a6fcd4e187e309c82e69a82cff103448659df0fe74330eaaae084084b47",
      "sha256:8edcd78c0e74cccb693113414e120004c49c55777944638456692a93f1d927e0",
      "sha256:37b8b784f8f65887736d86a9a019ac8a739ebf212a4ee2622ce719486700c951",
      "sha256:6a13667ebdd3546ec39325d0a2c2793f4e3338962b19f7e4bcf1982a9c50b6c7",
      "sha256:81e8b3f1583302b31b92c863ddd0749f8592a937897b9c6976b907e93af57ccf",
      "sha256:9f9b301f510ab2ebe52383e711eeac513e5931fc604a7b51315aba30cd79ed2e",
      "sha256:cf0f14d57839ec9b5a6cc7f0bfba341354405837d8770f8e60f95893d772b02d",
      "sha256:c41d95cd773da363d1b733681132009cfe8bf2a9188aabddb13b439dc4771e39",
      "sha256:2d816e6aea5b2f3bccfc36b1e88b5c0e9e195af9adf7e56366adb462e23f4885",
      "sha256:36c8e5d29937bef7e73bf58493b9a66d936577026e422532061ca09efc3af918",
      "sha256:5090eac1efa0b72a14698bf3454872fbb70e0e5a15ac4e99065da1e206b1e31f",
      "sha256:55c2c72149849b28c280592f5fecbc9473cd49d06b79317081bc41e73961fc47"
    ],
    "runner": "2.1.353 (Claude Code)",
    "base_prompt": "Answer the given question directly.",
    "answers": [
      {
        "id": "waterfall",
        "trial": 1,
        "arm": "with_skill",
        "output": "A",
        "prompt_tokens": 3585
      },
      {
        "id": "waterfall",
        "trial": 1,
        "arm": "no_skill",
        "output": "A",
        "prompt_tokens": 733
      },
      {
        "id": "waterfall",
        "trial": 2,
        "arm": "with_skill",
        "output": "A",
        "prompt_tokens": 3585
      },
      {
        "id": "waterfall",
        "trial": 2,
        "arm": "no_skill",
        "output": "A",
        "prompt_tokens": 733
      },
      {
        "id": "waterfall",
        "trial": 3,
        "arm": "with_skill",
        "output": "A",
        "prompt_tokens": 3585
      },
      {
        "id": "waterfall",
        "trial": 3,
        "arm": "no_skill",
        "output": "A",
        "prompt_tokens": 733
      },
      {
        "id": "analytics",
        "trial": 1,
        "arm": "with_skill",
        "output": "B. Delaying analytics. Under the skill's priority table, \"Bundle Size Optimization\" (`bundle-defer-third-party`) is CRITICAL, while \"Server-Side Performance\" (`server-cache-react`, per-request deduplication with React.cache()) is HIGH.",
        "prompt_tokens": 3590
      },
      {
        "id": "analytics",
        "trial": 1,
        "arm": "no_skill",
        "output": "B",
        "prompt_tokens": 738
      },
      {
        "id": "analytics",
        "trial": 2,
        "arm": "with_skill",
        "output": "B",
        "prompt_tokens": 3590
      },
      {
        "id": "analytics",
        "trial": 2,
        "arm": "no_skill",
        "output": "**A**",
        "prompt_tokens": 738
      },
      {
        "id": "analytics",
        "trial": 3,
        "arm": "with_skill",
        "output": "B",
        "prompt_tokens": 3590
      },
      {
        "id": "analytics",
        "trial": 3,
        "arm": "no_skill",
        "output": "A",
        "prompt_tokens": 738
      },
      {
        "id": "request-cache",
        "trial": 1,
        "arm": "with_skill",
        "output": "B",
        "prompt_tokens": 3578
      },
      {
        "id": "request-cache",
        "trial": 1,
        "arm": "no_skill",
        "output": "B",
        "prompt_tokens": 726
      },
      {
        "id": "request-cache",
        "trial": 2,
        "arm": "with_skill",
        "output": "B",
        "prompt_tokens": 3578
      },
      {
        "id": "request-cache",
        "trial": 2,
        "arm": "no_skill",
        "output": "A",
        "prompt_tokens": 726
      },
      {
        "id": "request-cache",
        "trial": 3,
        "arm": "with_skill",
        "output": "B",
        "prompt_tokens": 3578
      },
      {
        "id": "request-cache",
        "trial": 3,
        "arm": "no_skill",
        "output": "B",
        "prompt_tokens": 726
      },
      {
        "id": "chunk",
        "trial": 1,
        "arm": "with_skill",
        "output": "A",
        "prompt_tokens": 3577
      },
      {
        "id": "chunk",
        "trial": 1,
        "arm": "no_skill",
        "output": "A",
        "prompt_tokens": 725
      },
      {
        "id": "chunk",
        "trial": 2,
        "arm": "with_skill",
        "output": "A",
        "prompt_tokens": 3577
      },
      {
        "id": "chunk",
        "trial": 2,
        "arm": "no_skill",
        "output": "A",
        "prompt_tokens": 725
      },
      {
        "id": "chunk",
        "trial": 3,
        "arm": "with_skill",
        "output": "A",
        "prompt_tokens": 3577
      },
      {
        "id": "chunk",
        "trial": 3,
        "arm": "no_skill",
        "output": "A",
        "prompt_tokens": 725
      },
      {
        "id": "server-data",
        "trial": 1,
        "arm": "with_skill",
        "output": "A. Minimize serialized props (`server-serialization`) is in the HIGH-impact Server-Side Performance category. Hoist static JSX (`rendering-hoist-jsx`) is in the MEDIUM-impact Rendering Performance category.",
        "prompt_tokens": 3583
      },
      {
        "id": "server-data",
        "trial": 1,
        "arm": "no_skill",
        "output": "**A**",
        "prompt_tokens": 731
      },
      {
        "id": "server-data",
        "trial": 2,
        "arm": "with_skill",
        "output": "A",
        "prompt_tokens": 3583
      },
      {
        "id": "server-data",
        "trial": 2,
        "arm": "no_skill",
        "output": "**A.** Minimize serialized props. Vercel's guidance ranks server-side serialization as high impact, while hoisting static JSX is a low-impact rendering optimization.",
        "prompt_tokens": 731
      },
      {
        "id": "server-data",
        "trial": 3,
        "arm": "with_skill",
        "output": "A",
        "prompt_tokens": 3583
      },
      {
        "id": "server-data",
        "trial": 3,
        "arm": "no_skill",
        "output": "A",
        "prompt_tokens": 731
      },
      {
        "id": "preload",
        "trial": 1,
        "arm": "with_skill",
        "output": "B",
        "prompt_tokens": 3583
      },
      {
        "id": "preload",
        "trial": 1,
        "arm": "no_skill",
        "output": "B",
        "prompt_tokens": 731
      },
      {
        "id": "preload",
        "trial": 2,
        "arm": "with_skill",
        "output": "B",
        "prompt_tokens": 3583
      },
      {
        "id": "preload",
        "trial": 2,
        "arm": "no_skill",
        "output": "B",
        "prompt_tokens": 731
      },
      {
        "id": "preload",
        "trial": 3,
        "arm": "with_skill",
        "output": "B",
        "prompt_tokens": 3583
      },
      {
        "id": "preload",
        "trial": 3,
        "arm": "no_skill",
        "output": "**B**",
        "prompt_tokens": 731
      }
    ]
  },
  "history": [
    {
      "runner_model": "claude-haiku-5-5",
      "run_date": "2026-12-19",
      "effect_pp": 22.22,
      "verdict": "placebo"
    }
  ],
  "run_date": "2026-12-19"
};
