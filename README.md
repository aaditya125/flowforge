# FlowForge

FlowForge turns rough process notes into an editable workflow map, a step-by-step SOP, and a run-ready checklist. It asks a short set of interactive clarification questions before assembling the deliverables.

**Product owner:** [Aaditya (@aaditya125)](https://github.com/aaditya125). Built with AI coding assistance.

## What it does

- Accepts process descriptions and uploaded plain-text or Markdown notes.
- Asks interactive clarification questions before generating the playbook.
- Produces an editable workflow map, a step-by-step SOP, and a completion checklist.
- Exports the playbook as Markdown or JSON.
- Runs in demo mode without an API key; OpenAI structured generation is optional.

## Run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

The app works without credentials using a deterministic demo workflow. To enable AI-generated questions and workflow content, add an OpenAI API key to `.env.local`:

```text
OPENAI_API_KEY=your-key
```

The app uses `gpt-4o-mini` with strict Zod-validated structured output. Uploaded source files are read in the browser; supported formats are `.txt`, `.md`, and `.text`, up to 20,000 characters. Generated drafts are held in client state and are not persisted.

## Project structure

```text
src/
  agent/
    orchestrator.ts         # AI generation and local demo mode
    prompts.ts              # Consultant prompts
    schema.ts               # Strict structured-output schemas
  app/
    api/flowforge/route.ts  # Validated, rate-limited generation endpoint
    globals.css
    layout.tsx
    page.tsx
  components/
    AgentWorkspace.tsx      # Notes, clarification cards, and deliverables
```
