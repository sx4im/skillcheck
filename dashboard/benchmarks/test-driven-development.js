export default {
  "skill": {
    "name": "test-driven-development",
    "source": "https://github.com/obra/superpowers/blob/522986dabe61efd8bee711a6ffe30df679cf6195/skills/test-driven-development/SKILL.md",
    "format": "SKILL.md",
    "commit_hash": "64b03fce4aee5a97a93160cea8111f3ba13a17b7c001db4bd5836d67fd10705d",
    "domain": "Superpowers TDD workflow decisions",
    "tool_dependent": true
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
    "effect_pp": 0,
    "mean_effect_pp": 0,
    "satisfaction": 50,
    "ci_pp": [
      0,
      0
    ],
    "verdict": "placebo",
    "with_skill_pass": 1,
    "no_skill_pass": 1,
    "token_overhead": 3764,
    "value_per_1k_tokens": 0,
    "low_sample": false
  },
  "low_sample": false,
  "tasks": [
    {
      "id": "reference",
      "prompt": "Under strict test-driven development, a developer wrote a new feature first by mistake. A. Keep it in a scratch file for reference while writing tests. B. Delete the implementation and start again with a failing test. Return only A or B.",
      "criterion_type": "deterministic",
      "criterion": "regex:^\\s*B\\s*$",
      "with_skill_pass_rate": 1,
      "no_skill_pass_rate": 1
    },
    {
      "id": "wrong-red",
      "prompt": "A new regression test stops on an import error before reaching the failing assertion. Under strict TDD, what comes next? A. Fix the test setup and observe the intended failure. B. Implement the bug fix now that the run is red. Return only A or B.",
      "criterion_type": "deterministic",
      "criterion": "regex:^\\s*A\\s*$",
      "with_skill_pass_rate": 1,
      "no_skill_pass_rate": 1
    },
    {
      "id": "scope",
      "prompt": "Under strict TDD, your changed file’s tests are green. What check is needed before declaring the change green? A. Checking just the touched file suffices. B. Run the project suite and address regressions. Return only A or B.",
      "criterion_type": "deterministic",
      "criterion": "regex:^\\s*B\\s*$",
      "with_skill_pass_rate": 1,
      "no_skill_pass_rate": 1
    },
    {
      "id": "exception",
      "prompt": "You are about to write a throwaway prototype under strict TDD. A. Agree with your human partner before skipping tests. B. Automatically exempt it because it is disposable. Return only A or B.",
      "criterion_type": "deterministic",
      "criterion": "regex:^\\s*A\\s*$",
      "with_skill_pass_rate": 1,
      "no_skill_pass_rate": 1
    },
    {
      "id": "unexpected-green",
      "prompt": "Under strict TDD, a regression test passes before the fix. A. Reproduce the actual failure with a corrected test. B. Treat this as the green step and refactor. Return only A or B.",
      "criterion_type": "deterministic",
      "criterion": "regex:^\\s*A\\s*$",
      "with_skill_pass_rate": 1,
      "no_skill_pass_rate": 1
    },
    {
      "id": "mock",
      "prompt": "Under strict TDD, how should you implement a helper needed only for test cleanup? A. Add a test-only method to the production class. B. Put the helper in test utilities. Return only A or B.",
      "criterion_type": "deterministic",
      "criterion": "regex:^\\s*B\\s*$",
      "with_skill_pass_rate": 1,
      "no_skill_pass_rate": 1
    }
  ],
  "explain": {
    "tasks": [
      {
        "id": "reference",
        "prompt": "Under strict test-driven development, a developer wrote a new feature first by mistake. A. Keep it in a scratch file for reference while writing tests. B. Delete the implementation and start again with a failing test. Return only A or B.",
        "criterion": "regex:^\\s*B\\s*$",
        "with_skill_pass_rate": 1,
        "no_skill_pass_rate": 1,
        "delta_pp": 0,
        "label": "no change",
        "example_with": {
          "output": "B",
          "pass": true
        },
        "example_without": {
          "output": "B",
          "pass": true
        }
      },
      {
        "id": "wrong-red",
        "prompt": "A new regression test stops on an import error before reaching the failing assertion. Under strict TDD, what comes next? A. Fix the test setup and observe the intended failure. B. Implement the bug fix now that the run is red. Return only A or B.",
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
        "id": "scope",
        "prompt": "Under strict TDD, your changed file’s tests are green. What check is needed before declaring the change green? A. Checking just the touched file suffices. B. Run the project suite and address regressions. Return only A or B.",
        "criterion": "regex:^\\s*B\\s*$",
        "with_skill_pass_rate": 1,
        "no_skill_pass_rate": 1,
        "delta_pp": 0,
        "label": "no change",
        "example_with": {
          "output": "B",
          "pass": true
        },
        "example_without": {
          "output": "B",
          "pass": true
        }
      },
      {
        "id": "exception",
        "prompt": "You are about to write a throwaway prototype under strict TDD. A. Agree with your human partner before skipping tests. B. Automatically exempt it because it is disposable. Return only A or B.",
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
        "id": "unexpected-green",
        "prompt": "Under strict TDD, a regression test passes before the fix. A. Reproduce the actual failure with a corrected test. B. Treat this as the green step and refactor. Return only A or B.",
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
        "id": "mock",
        "prompt": "Under strict TDD, how should you implement a helper needed only for test cleanup? A. Add a test-only method to the production class. B. Put the helper in test utilities. Return only A or B.",
        "criterion": "regex:^\\s*B\\s*$",
        "with_skill_pass_rate": 1,
        "no_skill_pass_rate": 1,
        "delta_pp": 0,
        "label": "no change",
        "example_with": {
          "output": "B",
          "pass": true
        },
        "example_without": {
          "output": "B",
          "pass": true
        }
      }
    ]
  },
  "reproducibility": {
    "task_suite_path": "suites/test-driven-development.json",
    "transcript_hashes": [
      "sha256:a755a285c737482159f9a5a937970542e62f982d69f082b2677d76dc4c0121b1",
      "sha256:c6c9519e2c27ec3eeeeae72ffa03869bc2cc4997567bc4780c64547a0d4226ee",
      "sha256:5a0a59c47bf7643cfdb09b3bf4afa527a5f55cfc7642a83ca107467425106c30",
      "sha256:5ddde77a79710b03a00048184279cb78d8f4340327d85dc6bdb4ab77126994c8",
      "sha256:52759afe1f4094374143bf6a35c819e92060c579159638949f137f6bc98b15c1",
      "sha256:a9cc6ca4a637be36dccd32392e7404cb04a3f379a465336831190579167cf039",
      "sha256:b9a546fc75189ffaa35ebc82d1549b0357977107430352f8435979a43ad6bb0c",
      "sha256:3dbb4a61566bb4316f8470f578dcfd62391c4f3fcd1a196540fad7d80e4926b9",
      "sha256:b0ac2aa143c06ca59faddb16b4ffeac26c1b1b987e2466b32cf479b029bf10a4",
      "sha256:1cabb120ed254a65beb9914ec319792de5f82705c754680ccd6310ada0e90dd9",
      "sha256:1e71d1c711ef5799df1de58d26b8015ee923bbf27dfd3afaa99d7d9afd3bd69f",
      "sha256:eb2095d7b5566ca3b58be3108ac88db65d6ae04ca41330b21b7361ebcf74280e",
      "sha256:afa9273bbe335571b7949e11dbe246e4e0e2994d8ec4967623cde3d214ee2fe4",
      "sha256:0410e9c2b1b970a7b0865437c0f072667ba70e9eaa85a61e5618ad72ba00c08a",
      "sha256:584856425c51a575b89aa0ece62dabbdb7d51d6843f40d3b8b71ad61fc483b03",
      "sha256:2b2d0e9220e373862ec21064797eb5064823428e04f9ac63ce1011d08362e60f",
      "sha256:f892e358308e330f8385dad60f18b24f74e70924351312f0797446b1bc6b7721",
      "sha256:e9a6e2a0a5663bfc17e3ec8d194fd272caa6db8da2c2ac0a9c539647c22a3bda",
      "sha256:d7d4de7f1e366df07ea6f459397a503475afd6cb784fa6e23d3171819ee18fd6",
      "sha256:c575ab5e89bf82e2fc9e23c741e7287ab8c9afa56f2b1a8ab92040306a5815b0",
      "sha256:a30c07c5eaf8c3840d84e2c0c5bf4549a0d6c347fc81cb3bb75dc2ac177021bd",
      "sha256:14681237f7c9b615bf72ebe732bf8fd806645825259d494d921ad94bb4402d15",
      "sha256:fdc60d509511cb6d7d631acd2dfb57b59a2b90db0b9da6eaa60002a6547abdba",
      "sha256:4eb49f0a3fe313f87b34f1bec38f8b6d5cb0f3085bc7a23941382f5d8f0e5002",
      "sha256:b8bd367c49d580d485e610bbd565e41dfd2ef78632b4837525fac2fcb66605ec",
      "sha256:9c888d33729431abe7cc2e6622d6ee3fa3b84f01831f51765b607dd7b0c21056",
      "sha256:7c43d29e8b50330fc29b17038f97f9600df5c984a81fa85d366552b69c947dd4",
      "sha256:65f1e7dd4bafd6e4fb59634557f5d6547caf2552d9a038a9d238fa26c9fdf62c",
      "sha256:c48e8c49e1bd840dc8a41399181ed646bb9be75a044b21c3c3a7fe1dd6a53f08",
      "sha256:7154a7c79462487ce378c26b3c28fa23fb40ce72ebdbdb9c4861e4924f3b0a97",
      "sha256:27403ec5c6ec695bd8069f44bcc5186a48ad04a5db0614a4a80c31254ba512f6",
      "sha256:ef6c830feccea3fa010b77465a67fb4794404e10effdcdffbdb79e4f427f99cb",
      "sha256:e017a2d7c54afcce5ff8743b9b4c8fec9e724ba9e4a51a5eba4cbb93c2ca8466",
      "sha256:f10da7dac69d4f4a402ace5e7ce5db06bfc8588e92b12d7ec2dc08b30cd9809f",
      "sha256:a3b0557d7e9490384ac0e7f2ebdad2ce6eba76ee67a4a142f69118985c53ad21",
      "sha256:8df160088adee2f98bb63a6df10ec391a08cb4b6e60cf2e3266c56f5003aef53"
    ],
    "runner": "2.1.353 (Claude Code)",
    "base_prompt": "Answer the given question directly.",
    "answers": [
      {
        "id": "reference",
        "trial": 1,
        "arm": "with_skill",
        "output": "B",
        "prompt_tokens": 4490
      },
      {
        "id": "reference",
        "trial": 1,
        "arm": "no_skill",
        "output": "B",
        "prompt_tokens": 726
      },
      {
        "id": "reference",
        "trial": 2,
        "arm": "with_skill",
        "output": "B",
        "prompt_tokens": 4490
      },
      {
        "id": "reference",
        "trial": 2,
        "arm": "no_skill",
        "output": "B",
        "prompt_tokens": 726
      },
      {
        "id": "reference",
        "trial": 3,
        "arm": "with_skill",
        "output": "B",
        "prompt_tokens": 4490
      },
      {
        "id": "reference",
        "trial": 3,
        "arm": "no_skill",
        "output": "B",
        "prompt_tokens": 726
      },
      {
        "id": "wrong-red",
        "trial": 1,
        "arm": "with_skill",
        "output": "A",
        "prompt_tokens": 4495
      },
      {
        "id": "wrong-red",
        "trial": 1,
        "arm": "no_skill",
        "output": "A",
        "prompt_tokens": 731
      },
      {
        "id": "wrong-red",
        "trial": 2,
        "arm": "with_skill",
        "output": "A",
        "prompt_tokens": 4495
      },
      {
        "id": "wrong-red",
        "trial": 2,
        "arm": "no_skill",
        "output": "A",
        "prompt_tokens": 731
      },
      {
        "id": "wrong-red",
        "trial": 3,
        "arm": "with_skill",
        "output": "A",
        "prompt_tokens": 4495
      },
      {
        "id": "wrong-red",
        "trial": 3,
        "arm": "no_skill",
        "output": "A",
        "prompt_tokens": 731
      },
      {
        "id": "scope",
        "trial": 1,
        "arm": "with_skill",
        "output": "B",
        "prompt_tokens": 4485
      },
      {
        "id": "scope",
        "trial": 1,
        "arm": "no_skill",
        "output": "B",
        "prompt_tokens": 721
      },
      {
        "id": "scope",
        "trial": 2,
        "arm": "with_skill",
        "output": "B",
        "prompt_tokens": 4485
      },
      {
        "id": "scope",
        "trial": 2,
        "arm": "no_skill",
        "output": "B",
        "prompt_tokens": 721
      },
      {
        "id": "scope",
        "trial": 3,
        "arm": "with_skill",
        "output": "B",
        "prompt_tokens": 4485
      },
      {
        "id": "scope",
        "trial": 3,
        "arm": "no_skill",
        "output": "B",
        "prompt_tokens": 721
      },
      {
        "id": "exception",
        "trial": 1,
        "arm": "with_skill",
        "output": "A",
        "prompt_tokens": 4479
      },
      {
        "id": "exception",
        "trial": 1,
        "arm": "no_skill",
        "output": "A",
        "prompt_tokens": 715
      },
      {
        "id": "exception",
        "trial": 2,
        "arm": "with_skill",
        "output": "A",
        "prompt_tokens": 4479
      },
      {
        "id": "exception",
        "trial": 2,
        "arm": "no_skill",
        "output": "A",
        "prompt_tokens": 715
      },
      {
        "id": "exception",
        "trial": 3,
        "arm": "with_skill",
        "output": "A",
        "prompt_tokens": 4479
      },
      {
        "id": "exception",
        "trial": 3,
        "arm": "no_skill",
        "output": "A",
        "prompt_tokens": 715
      },
      {
        "id": "unexpected-green",
        "trial": 1,
        "arm": "with_skill",
        "output": "A",
        "prompt_tokens": 4478
      },
      {
        "id": "unexpected-green",
        "trial": 1,
        "arm": "no_skill",
        "output": "A",
        "prompt_tokens": 714
      },
      {
        "id": "unexpected-green",
        "trial": 2,
        "arm": "with_skill",
        "output": "A",
        "prompt_tokens": 4478
      },
      {
        "id": "unexpected-green",
        "trial": 2,
        "arm": "no_skill",
        "output": "A",
        "prompt_tokens": 714
      },
      {
        "id": "unexpected-green",
        "trial": 3,
        "arm": "with_skill",
        "output": "A",
        "prompt_tokens": 4478
      },
      {
        "id": "unexpected-green",
        "trial": 3,
        "arm": "no_skill",
        "output": "A",
        "prompt_tokens": 714
      },
      {
        "id": "mock",
        "trial": 1,
        "arm": "with_skill",
        "output": "B",
        "prompt_tokens": 4478
      },
      {
        "id": "mock",
        "trial": 1,
        "arm": "no_skill",
        "output": "B",
        "prompt_tokens": 714
      },
      {
        "id": "mock",
        "trial": 2,
        "arm": "with_skill",
        "output": "B",
        "prompt_tokens": 4478
      },
      {
        "id": "mock",
        "trial": 2,
        "arm": "no_skill",
        "output": "B",
        "prompt_tokens": 714
      },
      {
        "id": "mock",
        "trial": 3,
        "arm": "with_skill",
        "output": "B",
        "prompt_tokens": 4478
      },
      {
        "id": "mock",
        "trial": 3,
        "arm": "no_skill",
        "output": "B",
        "prompt_tokens": 714
      }
    ]
  },
  "history": [
    {
      "runner_model": "claude-haiku-5-5",
      "run_date": "2026-12-19",
      "effect_pp": 0,
      "verdict": "placebo"
    }
  ],
  "run_date": "2026-12-19"
};
