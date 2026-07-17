# Branch guide

The repository uses a linear stacked branch model so each review has one concern.

```text
main
└─ agent/transport-v2
   └─ agent/max-tool-surface
      └─ agent/install-docs
         └─ agent/after-effects-mcp-max
```

| Branch | Purpose | Install? |
|---|---|---|
| `main` | Dakkshin upstream baseline plus worktree hygiene | No; reference only |
| `agent/transport-v2` | Protocol V2 envelopes, atomic files, exact request matching, timeout and serialized calls | Development review |
| `agent/max-tool-surface` | 13 domain tools, validators, image output and Max ExtendScript panel | Development review |
| `agent/install-docs` | Safe installer, doctor, client examples and migration documentation | Release candidate review |
| `agent/after-effects-mcp-max` | Versioned package and final verification record | Yes; recommended |

No force push is required. Review ranges in order when possible:

```bash
git diff main...agent/transport-v2
git diff agent/transport-v2...agent/max-tool-surface
git diff agent/max-tool-surface...agent/install-docs
git diff agent/install-docs...agent/after-effects-mcp-max
```

The release branch contains every preceding commit. End users need only `agent/after-effects-mcp-max`.
