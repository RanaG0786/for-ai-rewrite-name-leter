# Free Agent Stack — researched 2026-12-12

Everything below is **free and open source** (MIT / Apache-2.0) plus **free model access**.
Star counts are from cross-checked published snapshots (Nov–Dec 2026); GitHub's API was
rate-limited from this sandbox so I could not re-poll every repo live. The **free model list is live-verified**
— I pulled it from OpenRouter's API a few minutes ago and saved it to `models.json`.

---

## 1. What I already built for you in this workspace

| File | What it is |
|---|---|
| `agentstack/parallel_agent.py` | Working orchestrator: plan → contracts → **N coders in parallel** → tests → review → merge to disk. Stdlib only, no pip installs. |
| `agentstack/roles/*.md` | 5 hardened role prompts: planner, architect, coder, tester, reviewer. |
| `agentstack/config.json` | Model fallback chain, concurrency, throttling, per-role model overrides. |
| `agentstack/models.json` | **Live** OpenRouter free-model catalog + every other free tier with real limits. |
| `agentstack/out/` | Output dir: spec, contracts, coder outputs, tests, review, merged repo. |

Already verified in the sandbox: syntax clean, dry-run works, file-block parser works,
**path-traversal from model output is blocked** (`../etc/passwd` → skipped), grouping works.

Try it right now without a key:

```bash
cd agentstack && python3 parallel_agent.py "a CLI habit tracker" --dry-run
```

Then with a free key (`https://openrouter.ai/keys`, no card):

```bash
export OPENROUTER_API_KEY=sk-or-...
python3 parallel_agent.py "your app idea" --groups 4 --concurrency 4
```

Your actual UI (the app) gets built by the coders; this script builds it. When you tell me
the app, I run this and hand each agent its slice.

---

## 2. The real bottleneck: free models (live-verified today)

Free *agents* are easy. Free *inference* is the constraint. Here is what actually has a
permanent free tier on 2026-12-12:

### OpenRouter `:free` — 14 models live right now, all tool-calling capable

| Model | Context | Tools | Best role |
|---|---|---|---|
| `nvidia/nemotron-3-ultra-550b-a55b:free` | 1,000,000 | yes | planner / architect (big reasoning) |
| `particle-ai/particle-1:free` | 1,048,576 | yes | **coder** (post-trained on DeepSeek V4.1 Flash for coding agents, fewer tool-call tokens) |
| `nvidia/nemotron-3.5-super-vl:free` | 1,000,000 | yes | reviewer (multimodal: can read screenshots) |
| `nvidia/nemotron-3.5-lightning:free` | 1,000,000 | yes | tester / fast edits |
| `google/gemma-4-31b-it:free` | 262,144 | yes | general fallback |
| `google/gemma-4-26b-a4b-it:free` | 262,144 | yes | cheap fallback |
| `scaledown/toolcall:free` | 1,000,000 | yes | tool-call router |
| `~recursive/flint-latest:free` / `flint-v1.1:free` | 262,144 | yes | coding agents |
| `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` | 256,000 | yes | audio/image/video in |
| `liquid/lfm-3-1.7b:free` | 262,144 | yes | trivial calls |
| `openrouter/free` | 200,000 | yes | **auto-router — never hardcode, use as last resort** |

**Limits:** 20 req/min, **50 req/day** under $10 lifetime spend → **1,000 req/day** once you've
bought $10 of credits (that $10 stays yours, and the boost is permanent). Free pool has no
Qwen/DeepSeek/Llama right now — the list churns monthly, which is why `config.json` uses a
fallback chain and ends in `openrouter/free`.

### Other permanent free tiers

| Provider | Free allowance | Trains on your data? | Verdict |
|---|---|---|---|
| **Groq** | ~30 RPM, 1k–14k req/day, gpt-oss-120b/20b | No | best for high-frequency agent steps |
| **Google AI Studio** (Gemini Flash / Flash-Lite) | per-project quota, no card | Yes outside UK/CH/EEA/EU | best quality free, avoid for private code |
| **Cerebras** | 1M tok/day, 30 RPM | No | fast, but free context capped ~8k — bad for agents |
| **NVIDIA NIM** | ~40 RPM, 91 endpoints, Nemotron | Check | widest catalog |
| **Cloudflare Workers AI** | 10k Neurons/day | No | good for embeddings/classification |
| **Mistral** | ~1B tok/month | **requires opt-in training** | high volume, real privacy cost |
| **Ollama (local)** | unlimited, $0 | Never leaves machine | needs ~16 GB VRAM to be a usable coder |
| ❌ GitHub Models | **retired 2026-07-30** | — | dead |
| ❌ Together / HuggingFace free credits | gone | — | dead |

**My recommendation:** OpenRouter as the single gateway (`config.json` already does this), Groq
as the high-RPM overflow, Ollama if you want a fully offline private build. Drop the $10 once —
1,000 req/day free across Nemotron 550B and Particle-1 is more free agent compute than any paid
$20/mo plan gives you.

---

## 3. The agent roster — what to run, tiered by what this workspace can do

### Tier A — Multi-agent frameworks (library you code against)

| Framework | Stars | Licence | Runs here? | Why pick it |
|---|---|---|---|---|
| **LangGraph** | ~45k | MIT | ✅ (v1.3.3) | durable state, human-in-loop interrupts, best control for branching builds |
| **CrewAI** | ~61k | MIT | ✅ (v1.15.52) | least boilerplate for role-based crews — closest to your "give each agent a job" idea |
| **OpenAI Agents SDK** | ~31k | MIT | ✅ (v0.27.0) | lightweight handoffs + guardrails, provider-agnostic |
| **Pydantic AI** | ~22k | MIT | ✅ (v2.81.0) | typed I/O end-to-end — catches agents returning garbage before it hits disk |
| **Agno** | ~43k | Apache-2.0 | ✅ (v3.3.3) | agents as durable services + AgentOS web UI |
| **smolagents** | ~30k | Apache-2.0 | ✅ (v1.26.0) | 1k lines, code-as-action; great for cheap throwaway agents |
| **Google ADK** | ~22k | Apache-2.0 | ✅ | Gemini-native, hierarchical agents, built-in debug UI |
| **Microsoft Agent Framework** | ~14k (repo reset) | MIT | ✅ | successor to AutoGen + Semantic Kernel; AutoGen is effectively archived |
| **LangChain** | ~150k | MIT | ✅ | max integrations, quickest single agent |
| **Mastra** | ~30k | Apache-2.0 (ee/ proprietary) | ✅ npm 1.89.0 | TypeScript equivalent if you want a JS/TS app |
| **DeerFlow 2** | ~86k | MIT | ⚠️ needs Docker | ByteDance's "super agent harness": skills, sub-agents, sandboxes, memory, Slack/Telegram gateway. Trending #1 on GitHub in Feb 2026. Heaviest free option that actually finishes long jobs. |
| **LlamaIndex / Haystack** | ~53k / ~27k | MIT / Apache-2.0 | ✅ | only if the app is document/RAG-first |

### Tier B — Autonomous coding agents (they write whole files, not chat)

| Agent | Stars | Licence | Runs here? | Note |
|---|---|---|---|---|
| **OpenHands** | ~90–94k | MIT | ❌ needs Docker | most autonomous; SWE-bench leader among OSS; its **Agent Canvas** can drive Claude Code, Codex, Aider, OpenCode via ACP |
| **Cline** | ~70–72k | Apache-2.0 | ⚠️ IDE/CLI only | Plan/Act modes, Kanban board with **per-card git worktrees = true parallel agents**, headless CLI for CI |
| **goose** | ~55k | Apache-2.0 | ⚠️ desktop/CLI | Linux Foundation (Agentic AI Foundation); Rust; 70+ MCP extensions; **up to 10 parallel subagents** |
| **OpenCode** | ~229k | MIT | ⚠️ TUI | 75+ providers, parallel sessions, built-in General/Explore/Scout subagents |
| **Aider** | ~30k | Apache-2.0 | ⚠️ CLI | git-native, every edit an atomic commit, architect mode (planner + cheap editor) — cleanest rollbacks |
| **Goose / Kilo Code / Roo** | — | Apache-2.0 | partial | Cline lineage, 500+ model support |
| **Agent Orchestrator** | ~14k | Apache-2.0 | ❌ desktop | fans work across 35+ agents, one git worktree per task, CI failures routed back to the owning agent |

⚠️ = real tool but it wants an editor/terminal/desktop session, which a sandbox can't host. That's
exactly why I built `parallel_agent.py` instead of just pointing you at Cline: it does the same
job — isolated context per agent, parallel fan-out, merge — but headless, free, and runnable here.

### Tier C — Specialists worth wiring in later

| Agent | Stars | Licence | Does |
|---|---|---|---|
| **browser-use** | high | MIT | the agent drives a real browser — good for E2E UI checks |
| **GPT-Researcher** | high | Apache-2.0 | parallel research sub-agents → cited report |
| **SWE-agent** | high | MIT | fixes GitHub issues end-to-end |
| **MCP servers** (`modelcontextprotocol/servers`) | top-tier | MIT | the standard tool layer — filesystem, git, fetch, sqlite, memory |
| **Langflow / Dify / n8n** | 157k / 162k / 212k | MIT / mod-Apache / *source-available* | visual builders — skip for a code app; n8n is **not** OSI-open-source |

---

## 4. The team I'd assign your app to

When you tell me the app, this is the split — every agent gets an isolated context and its own
files, so nothing collides:

```
PLANNER   (nemotron-3-ultra)    → spec: user stories, file tree, definition of done
   ↓
ARCHITECT (nemotron-3-ultra)    → frozen signatures + import graph + build order
   ↓
┌──────────────┬──────────────┬──────────────┬──────────────┐
 CODER-1        CODER-2        CODER-3        CODER-4      ← PARALLEL
 (particle-1)   (particle-1)   (nemotron-3.5   (gemma-4-31b)
 leaf modules   core logic     UI/CLI          glue/config
└──────────────┴──────────────┴──────────────┴──────────────┘
   ↓
TESTER    (nemotron-3.5-lightning) → independent suite against the contracts
   ↓
REVIEWER  (nemotron-3.5-super-vl)  → BLOCK/PASS + file:line fixes
   ↓
MERGE → run tests → fix loop
```

The two rules that make parallel agents actually work (and the reason most attempts fail):

1. **The architect freezes signatures before any coder starts.** Agents inventing their own
   function names is the #1 cause of unmergeable parallel output.
2. **One agent owns exactly one file set.** No agent may touch another's files — enforced in
   `roles/coder.md` and by the parser in `parallel_agent.py`.

---

## 5. Honest gotchas

- **50 requests/day is not enough for a real app.** A 4-agent build is ~8 requests; a fix loop is
  30+. Spend the $10 once → 1,000/day permanently. Otherwise split builds across days or add Groq.
- **20 req/min cap** → `config.json` paces at 3.2s. Raise concurrency only after the $10.
- **Free models drift.** A model ID that works today can be delisted next month. The fallback
  chain ending in `openrouter/free` is the fix — don't hardcode one model anywhere.
- **Quality ceiling.** Free 30–550B models are genuinely good at single-file work and shaky at
  10-file coherence. The architect step plus the reviewer gate is what compensates.
- **No Docker, no GPU in this workspace.** So OpenHands, DeerFlow's sandbox, and Ollama-local are
  out *here*, but they're on the list for your own machine.
- **Privacy.** Google AI Studio and Mistral free tiers train on your prompts. If the app is
  sensitive, use Groq + Ollama and never the free Gemini/Mistral keys.

---

## 6. Sources
Cross-checked: GitHub repo pages (`bytedance/deer-flow` 86.4k MIT confirmed), OpenRouter
`/api/v1/models` (live), PyPI/npm version checks (live), plus Nov–Dec 2026 roundups from
Firecrawl, LangChain, Agent Systems, opensourcealternatives, ml.ai, Security Boulevard,
betterclaw and r/better_claw + r/AI_Agents threads.
