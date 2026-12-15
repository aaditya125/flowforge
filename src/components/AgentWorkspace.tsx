"use client";

import {
  ArrowDown,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  ClipboardCheck,
  Download,
  FileText,
  GitBranch,
  LoaderCircle,
  Plus,
  RotateCcw,
  Sparkles,
  Upload,
  Workflow as WorkflowIcon,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  ClarificationSchema,
  WorkflowSchema,
  type Clarification,
  type Workflow,
  type WorkflowNode,
} from "@/agent/schema";

type Phase = "idle" | "clarifying" | "questions" | "building" | "ready";
type DeliverableTab = "workflow" | "sop" | "checklist";

const initialProcess =
  "When a new client inquiry arrives, the team checks that the contact details and project brief are complete. If anything is missing, they ask the client to provide it. Once the brief is ready, the team reviews fit and sends the client a proposal. If the client accepts, the project is handed off to delivery and the client is welcomed. If they decline, the inquiry is marked closed.";

const agentStages = [
  { id: "read", title: "Reading your process notes", description: "Finding the people, actions, and handoffs" },
  { id: "clarify", title: "Clarifying the important details", description: "Preparing a few questions for you" },
  { id: "structure", title: "Structuring the workflow", description: "Connecting decisions, owners, and outcomes" },
  { id: "deliver", title: "Preparing your deliverables", description: "Aligning the SOP and checklist" },
];

export default function AgentWorkspace() {
  const [processText, setProcessText] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [questions, setQuestions] = useState<Clarification["questions"]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [workflow, setWorkflow] = useState<Workflow | null>(null);
  const [checkedItems, setCheckedItems] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<DeliverableTab>("workflow");
  const [error, setError] = useState("");
  const [isReadingFile, setIsReadingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const answeredCount = useMemo(
    () => questions.filter((question) => answers[question.id]?.trim()).length,
    [answers, questions],
  );
  const canBuild = questions.length > 0 && answeredCount === questions.length;

  function setStageAnswer(id: string, value: string) {
    setAnswers((current) => ({ ...current, [id]: value }));
  }

  async function sendRequest<T>(
    payload: Record<string, unknown>,
    schema: { parse: (value: unknown) => T },
  ): Promise<T> {
    const response = await fetch("/api/flowforge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result: unknown = await response.json();
    if (!response.ok) {
      const message =
        typeof result === "object" &&
        result !== null &&
        "error" in result &&
        typeof result.error === "string"
          ? result.error
          : "FlowForge couldn't complete the request.";
      throw new Error(message);
    }
    return schema.parse(result);
  }

  async function startAnalysis() {
    setError("");
    setWorkflow(null);
    setQuestions([]);
    setAnswers({});
    setCheckedItems(new Set());
    setPhase("clarifying");
    try {
      const result = await sendRequest(
        { stage: "clarify", processText },
        ClarificationSchema,
      );
      setQuestions(result.questions);
      setPhase("questions");
    } catch (requestError) {
      setPhase("idle");
      setError(
        requestError instanceof Error
          ? requestError.message
          : "FlowForge couldn't analyze those notes. Please try again.",
      );
    }
  }

  async function generateDeliverables() {
    setError("");
    setPhase("building");
    try {
      const result = await sendRequest(
        {
          stage: "build",
          processText,
          clarifications: questions.map((question) => ({
            question: question.question,
            answer: answers[question.id],
          })),
        },
        WorkflowSchema,
      );
      setWorkflow(result);
      setCheckedItems(new Set());
      setActiveTab("workflow");
      setPhase("ready");
    } catch (requestError) {
      setPhase("questions");
      setError(
        requestError instanceof Error
          ? requestError.message
          : "FlowForge couldn't build the workflow. Please try again.",
      );
    }
  }

  async function readFile(file?: File) {
    if (!file) return;
    if (!/\.(txt|md|text)$/i.test(file.name)) {
      setError("Upload a plain text or Markdown file (.txt, .md, or .text).");
      return;
    }
    setError("");
    setIsReadingFile(true);
    try {
      const text = await file.text();
      if (!text.trim()) throw new Error("That file is empty.");
      setProcessText(text.slice(0, 20_000));
    } catch (fileError) {
      setError(
        fileError instanceof Error ? fileError.message : "The file couldn't be read.",
      );
    } finally {
      setIsReadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function updateNode(id: string, updates: Partial<WorkflowNode>) {
    setWorkflow((current) =>
      current
        ? {
            ...current,
            nodes: current.nodes.map((node) =>
              node.id === id ? { ...node, ...updates } : node,
            ),
          }
        : current,
    );
  }

  function downloadReport(format: "markdown" | "json") {
    if (!workflow) return;
    let content: string;
    let mimeType: string;
    let extension: string;

    if (format === "json") {
      content = JSON.stringify(workflow, null, 2);
      mimeType = "application/json";
      extension = "json";
    } else {
      content = [
        `# ${workflow.title}`,
        "",
        workflow.summary,
        "",
        "## Workflow",
        ...workflow.nodes.map(
          (node, index) =>
            `${index + 1}. **${node.title}** (${node.kind}) — ${node.description}${node.owner ? ` _Owner: ${node.owner}_` : ""}${node.outcomes?.length ? `\n   - Outcomes: ${node.outcomes.join(" / ")}` : ""}`,
        ),
        "",
        "## Standard Operating Procedure",
        ...workflow.sopSteps.map(
          (step, index) =>
            `${index + 1}. **${step.title}**${step.owner ? ` — ${step.owner}` : ""}\n   ${step.instructions}`,
        ),
        "",
        "## Checklist",
        ...workflow.checklist.map(
          (item) =>
            `- [${checkedItems.has(item.id) ? "x" : " "}] ${item.task}${item.owner ? ` — ${item.owner}` : ""}\n  - Done when: ${item.doneWhen}`,
        ),
        "",
        "## Assumptions to confirm",
        ...workflow.assumptions.map((assumption) => `- ${assumption}`),
        "",
      ].join("\n");
      mimeType = "text/markdown";
      extension = "md";
    }

    const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${workflow.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.${extension}`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const stageIndex =
    phase === "clarifying"
      ? 1
      : phase === "questions"
        ? 2
        : phase === "building"
          ? 3
          : phase === "ready"
            ? 4
            : 0;

  return (
    <main className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-white/[0.07] bg-[#090b12]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[68px] max-w-[1600px] items-center justify-between px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-400/20">
              <WorkflowIcon size={19} strokeWidth={2.2} />
            </div>
            <div>
              <div className="text-[15px] font-semibold tracking-tight text-zinc-100">
                FlowForge
              </div>
              <div className="hidden text-[11px] text-zinc-500 sm:block">
                Operations, made clear
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-emerald-400/15 bg-emerald-400/[0.06] px-3 py-1.5 text-xs font-medium text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            {phase === "building" || phase === "clarifying" ? "Agent working" : "Workspace ready"}
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1600px] grid-cols-1 gap-5 p-4 sm:p-6 lg:grid-cols-[350px_minmax(0,1fr)] lg:gap-6 lg:p-8">
        <aside className="space-y-5">
          <section className="rounded-2xl border border-white/[0.08] bg-[#10131d]/90 p-5 shadow-[0_20px_60px_-40px_rgba(0,0,0,.8)]">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-300">
                  Process brief
                </p>
                <h1 className="mt-2 text-lg font-semibold tracking-tight text-zinc-100">
                  Start with the messy version.
                </h1>
              </div>
              <div className="rounded-lg bg-white/[0.04] p-2 text-zinc-400">
                <FileText size={17} />
              </div>
            </div>
            <p className="mb-4 text-sm leading-6 text-zinc-400">
              Paste meeting notes, a transcript, or a rough description. FlowForge will ask a few focused questions before shaping it into an operating playbook.
            </p>
            <label htmlFor="process-notes" className="sr-only">
              Describe the process or paste notes
            </label>
            <textarea
              id="process-notes"
              value={processText}
              onChange={(event) => setProcessText(event.target.value.slice(0, 20_000))}
              placeholder="Describe what happens today, even if it's incomplete..."
              maxLength={20_000}
              className="min-h-[205px] w-full resize-y rounded-xl border border-white/[0.09] bg-[#090b12] px-3.5 py-3 text-sm leading-6 text-zinc-200 outline-none transition placeholder:text-zinc-600 focus:border-indigo-400/50 focus:ring-2 focus:ring-indigo-400/10"
            />
            <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-600">
              <span>{processText.length.toLocaleString()} / 20,000 characters</span>
              <button
                type="button"
                onClick={() => {
                  setProcessText(initialProcess);
                  setError("");
                }}
                className="text-zinc-400 underline decoration-zinc-700 underline-offset-4 transition hover:text-zinc-200"
              >
                Load example
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.text,text/plain,text/markdown"
              className="hidden"
              onChange={(event) => void readFile(event.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isReadingFile}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/[0.13] px-3 py-2.5 text-xs font-medium text-zinc-400 transition hover:border-indigo-400/40 hover:bg-indigo-400/[0.04] hover:text-indigo-200 disabled:opacity-50"
            >
              {isReadingFile ? <LoaderCircle className="animate-spin" size={15} /> : <Upload size={15} />}
              {isReadingFile ? "Reading file..." : "Upload notes (.txt or .md)"}
            </button>
            <button
              type="button"
              onClick={() => void startAnalysis()}
              disabled={processText.trim().length < 20 || phase === "clarifying" || phase === "building"}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-950/30 transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-zinc-700 disabled:text-zinc-400 disabled:shadow-none"
            >
              {phase === "clarifying" ? (
                <LoaderCircle className="animate-spin" size={16} />
              ) : (
                <Sparkles size={16} />
              )}
              {phase === "clarifying" ? "Reviewing process..." : "Map my process"}
              {phase !== "clarifying" && <ArrowRight size={15} />}
            </button>
          </section>

          <section className="rounded-2xl border border-white/[0.08] bg-[#10131d]/90 p-5">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">
                  Agent activity
                </p>
                <h2 className="mt-1 text-sm font-semibold text-zinc-200">
                  From notes to playbook
                </h2>
              </div>
              {phase === "ready" ? (
                <CheckCircle2 className="text-emerald-400" size={18} />
              ) : phase === "clarifying" || phase === "building" ? (
                <LoaderCircle className="animate-spin text-indigo-300" size={18} />
              ) : (
                <Sparkles className="text-zinc-600" size={17} />
              )}
            </div>
            <ol className="space-y-0">
              {agentStages.map((stage, index) => {
                const complete = index < stageIndex;
                const active =
                  (phase === "clarifying" && index === 1) ||
                  (phase === "building" && index >= 2 && index <= 3);
                return (
                  <li key={stage.id} className="relative flex gap-3 pb-5 last:pb-0">
                    {index < agentStages.length - 1 && (
                      <span className="absolute left-[11px] top-6 h-[calc(100%-12px)] w-px bg-white/[0.08]" />
                    )}
                    <span
                      className={`relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                        complete
                          ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                          : active
                            ? "border-indigo-400/40 bg-indigo-400/10 text-indigo-200"
                            : "border-white/10 bg-[#151925] text-zinc-600"
                      }`}
                    >
                      {complete ? (
                        <Check size={12} />
                      ) : active ? (
                        <LoaderCircle className="animate-spin" size={12} />
                      ) : (
                        <Circle size={7} fill="currentColor" />
                      )}
                    </span>
                    <div className="min-w-0 pt-0.5">
                      <div className={`text-xs font-medium ${active || complete ? "text-zinc-200" : "text-zinc-500"}`}>
                        {stage.title}
                      </div>
                      <div className="mt-1 text-[11px] leading-4 text-zinc-600">
                        {stage.description}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
            {error && (
              <div role="alert" className="mt-4 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2.5 text-xs leading-5 text-rose-200">
                {error}
              </div>
            )}
          </section>

          <div className="flex items-center gap-2 px-1 text-[11px] leading-5 text-zinc-600">
            <Circle className="shrink-0 text-indigo-400" size={10} fill="currentColor" />
            Drafts stay in this browser session. Review AI-generated steps before using them operationally.
          </div>
        </aside>

        <section className="min-w-0">
          <div className="min-h-[680px] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#10131d]/90 shadow-[0_24px_70px_-45px_rgba(0,0,0,.9)]">
            <div className="flex flex-col gap-4 border-b border-white/[0.07] px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-7">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
                  <span className="text-indigo-300">Workspace</span>
                  <span>/</span>
                  <span>{workflow?.title ?? "New process"}</span>
                </div>
                <h2 className="mt-2 text-xl font-semibold tracking-tight text-zinc-100">
                  {workflow?.title ?? "Your operations canvas"}
                </h2>
                <p className="mt-1 max-w-2xl text-sm leading-6 text-zinc-400">
                  {workflow?.summary ??
                    "Your workflow, SOP, and checklist will appear here as one connected, editable playbook."}
                </p>
              </div>
              {workflow && (
                <details className="group relative shrink-0">
                  <summary className="flex list-none items-center gap-2 rounded-lg border border-white/[0.1] bg-white/[0.03] px-3.5 py-2.5 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.07]">
                    <Download size={15} />
                    Export
                    <ChevronDown className="transition group-open:rotate-180" size={14} />
                  </summary>
                  <div className="absolute right-0 top-[calc(100%+8px)] z-10 min-w-44 rounded-xl border border-white/10 bg-[#171b28] p-1.5 shadow-2xl">
                    <button
                      type="button"
                      onClick={() => downloadReport("markdown")}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-xs text-zinc-300 hover:bg-white/[0.06]"
                    >
                      <FileText size={14} /> Download Markdown
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadReport("json")}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-xs text-zinc-300 hover:bg-white/[0.06]"
                    >
                      <Download size={14} /> Export JSON
                    </button>
                  </div>
                </details>
              )}
            </div>

            {phase === "questions" && (
              <div className="mx-5 mt-5 rounded-xl border border-indigo-400/20 bg-indigo-400/[0.05] p-4 sm:mx-7 sm:p-5">
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-indigo-400/10 p-2 text-indigo-200">
                    <Sparkles size={17} />
                  </div>
                  <div className="flex-1">
                    <h3 className="text-sm font-semibold text-zinc-100">
                      A few details before I map this
                    </h3>
                    <p className="mt-1 text-xs leading-5 text-zinc-400">
                      Answer these focused questions so the workflow reflects how your team actually works.
                    </p>
                  </div>
                  <span className="rounded-full border border-indigo-300/15 px-2 py-1 text-[10px] font-medium text-indigo-200">
                    {questions.length} questions
                  </span>
                </div>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  {questions.map((question, index) => (
                    <div
                      key={question.id}
                      className="rounded-xl border border-white/[0.07] bg-[#0c0f17] p-3.5"
                    >
                      <label
                        htmlFor={`answer-${question.id}`}
                        className="mb-2.5 block text-xs font-medium leading-5 text-zinc-200"
                      >
                        <span className="mr-2 text-indigo-300">0{index + 1}</span>
                        {question.question}
                      </label>
                      {question.options ? (
                        <select
                          id={`answer-${question.id}`}
                          value={answers[question.id] ?? ""}
                          onChange={(event) => setStageAnswer(question.id, event.target.value)}
                          className="w-full rounded-lg border border-white/[0.1] bg-[#141824] px-3 py-2.5 text-xs text-zinc-200 outline-none focus:border-indigo-400/50"
                        >
                          <option value="">Choose an answer...</option>
                          {question.options.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <textarea
                          id={`answer-${question.id}`}
                          value={answers[question.id] ?? ""}
                          onChange={(event) => setStageAnswer(question.id, event.target.value)}
                          placeholder="Add a short answer..."
                          rows={2}
                          maxLength={500}
                          className="w-full resize-y rounded-lg border border-white/[0.1] bg-[#141824] px-3 py-2.5 text-xs leading-5 text-zinc-200 outline-none placeholder:text-zinc-600 focus:border-indigo-400/50"
                        />
                      )}
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[11px] text-zinc-500">
                    {answeredCount} of {questions.length} answered
                  </span>
                  <button
                    type="button"
                    onClick={() => void generateDeliverables()}
                    disabled={!canBuild}
                    className="flex items-center gap-2 rounded-lg bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-zinc-700 disabled:text-zinc-400"
                  >
                    Build my playbook <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            )}

            {workflow ? (
              <>
                <div className="flex gap-1 overflow-x-auto border-b border-white/[0.07] px-5 pt-4 sm:px-7">
                  <TabButton
                    active={activeTab === "workflow"}
                    icon={<GitBranch size={14} />}
                    label="Workflow"
                    onClick={() => setActiveTab("workflow")}
                  />
                  <TabButton
                    active={activeTab === "sop"}
                    icon={<FileText size={14} />}
                    label="SOP"
                    onClick={() => setActiveTab("sop")}
                  />
                  <TabButton
                    active={activeTab === "checklist"}
                    icon={<ClipboardCheck size={14} />}
                    label="Checklist"
                    onClick={() => setActiveTab("checklist")}
                    count={`${checkedItems.size}/${workflow.checklist.length}`}
                  />
                </div>

                <div className="p-5 sm:p-7">
                  {activeTab === "workflow" && (
                    <div className="mx-auto max-w-3xl">
                      <div className="mb-5 flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-semibold text-zinc-100">Process map</h3>
                          <p className="mt-1 text-xs text-zinc-500">
                            Select a title or description to edit it in place.
                          </p>
                        </div>
                        <span className="rounded-full border border-white/[0.08] px-2.5 py-1 text-[10px] text-zinc-500">
                          {workflow.nodes.length} nodes
                        </span>
                      </div>
                      <div className="space-y-0">
                        {workflow.nodes.map((node, index) => (
                          <div key={node.id}>
                            <WorkflowNodeCard
                              node={node}
                              index={index}
                              onChange={(updates) => updateNode(node.id, updates)}
                            />
                            {index < workflow.nodes.length - 1 && (
                              <div className="flex h-9 items-center pl-7 text-zinc-600">
                                <span className="h-full border-l border-dashed border-white/[0.13]" />
                                <ArrowDown className="-ml-[7px] mt-5 bg-[#10131d]" size={14} />
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                      {workflow.assumptions.length > 0 && (
                        <div className="mt-7 rounded-xl border border-amber-300/15 bg-amber-300/[0.04] p-4">
                          <div className="mb-2 text-xs font-semibold text-amber-200">
                            Confirm before rollout
                          </div>
                          <ul className="space-y-1.5">
                            {workflow.assumptions.map((assumption) => (
                              <li key={assumption} className="flex gap-2 text-xs leading-5 text-zinc-400">
                                <span className="text-amber-300">•</span>
                                {assumption}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === "sop" && (
                    <div className="mx-auto max-w-3xl">
                      <div className="mb-5">
                        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                          <FileText size={16} className="text-indigo-300" />
                          Standard Operating Procedure
                        </div>
                        <p className="mt-1 text-xs text-zinc-500">
                          A consistent sequence for running this process.
                        </p>
                      </div>
                      <ol className="space-y-3">
                        {workflow.sopSteps.map((step, index) => (
                          <li
                            key={step.id}
                            className="flex gap-4 rounded-xl border border-white/[0.07] bg-[#0c0f17] p-4"
                          >
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-400/10 text-xs font-semibold text-indigo-200">
                              {String(index + 1).padStart(2, "0")}
                            </span>
                            <div>
                              <h4 className="text-sm font-medium text-zinc-100">{step.title}</h4>
                              <p className="mt-1.5 text-xs leading-6 text-zinc-400">
                                {step.instructions}
                              </p>
                              {(step.owner || step.frequency) && (
                                <div className="mt-3 flex flex-wrap gap-2">
                                  {step.owner && <MetaPill label="Owner" value={step.owner} />}
                                  {step.frequency && <MetaPill label="When" value={step.frequency} />}
                                </div>
                              )}
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {activeTab === "checklist" && (
                    <div className="mx-auto max-w-3xl">
                      <div className="mb-5 flex items-center justify-between">
                        <div>
                          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                            <ClipboardCheck size={16} className="text-indigo-300" />
                            Run-of-show checklist
                          </div>
                          <p className="mt-1 text-xs text-zinc-500">
                            Check each item as your team completes it.
                          </p>
                        </div>
                        <span className="text-xs font-medium text-zinc-400">
                          {checkedItems.size} / {workflow.checklist.length} done
                        </span>
                      </div>
                      <div className="space-y-2.5">
                        {workflow.checklist.map((item) => {
                          const checked = checkedItems.has(item.id);
                          return (
                            <label
                              key={item.id}
                              className={`flex cursor-pointer gap-3 rounded-xl border p-4 transition ${
                                checked
                                  ? "border-emerald-400/15 bg-emerald-400/[0.035]"
                                  : "border-white/[0.07] bg-[#0c0f17] hover:border-white/[0.12]"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setCheckedItems((current) => {
                                    const next = new Set(current);
                                    if (next.has(item.id)) next.delete(item.id);
                                    else next.add(item.id);
                                    return next;
                                  })
                                }
                                className="sr-only"
                              />
                              <span
                                className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-md border ${
                                  checked
                                    ? "border-emerald-400 bg-emerald-400 text-[#07120d]"
                                    : "border-zinc-600 bg-transparent text-transparent"
                                }`}
                              >
                                <Check size={12} strokeWidth={3} />
                              </span>
                              <span className="min-w-0">
                                <span className={`block text-sm font-medium ${checked ? "text-zinc-400 line-through" : "text-zinc-200"}`}>
                                  {item.task}
                                </span>
                                <span className="mt-1 block text-xs leading-5 text-zinc-500">
                                  Done when: {item.doneWhen}
                                </span>
                                {item.owner && (
                                  <span className="mt-2 inline-flex rounded-md bg-white/[0.04] px-2 py-1 text-[10px] text-zinc-500">
                                    Owner · {item.owner}
                                  </span>
                                )}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <div className="mt-8 flex justify-end border-t border-white/[0.06] pt-5">
                    <button
                      type="button"
                      onClick={() => {
                        setWorkflow(null);
                        setQuestions([]);
                        setAnswers({});
                        setPhase("idle");
                        setError("");
                      }}
                      className="flex items-center gap-2 text-xs text-zinc-500 transition hover:text-zinc-200"
                    >
                      <RotateCcw size={13} /> Start another process
                    </button>
                  </div>
                </div>
              </>
            ) : phase === "clarifying" || phase === "building" ? (
              <div className="flex min-h-[480px] flex-col items-center justify-center px-6 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-indigo-400/20 bg-indigo-400/[0.08] text-indigo-200">
                  <LoaderCircle className="animate-spin" size={24} />
                </div>
                <h3 className="mt-5 text-base font-semibold text-zinc-100">
                  {phase === "clarifying" ? "Finding the right questions" : "Connecting your process"}
                </h3>
                <p className="mt-2 max-w-sm text-sm leading-6 text-zinc-500">
                  {phase === "clarifying"
                    ? "The agent is identifying the details that will make your workflow actionable."
                    : "The workflow, SOP, and checklist are being aligned into one playbook."}
                </p>
                <div className="mt-6 flex items-center gap-1.5">
                  {[0, 1, 2].map((dot) => (
                    <span
                      key={dot}
                      className="h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-400"
                      style={{ animationDelay: `${dot * 160}ms` }}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex min-h-[540px] flex-col items-center justify-center px-6 text-center">
                <div className="relative flex h-24 w-24 items-center justify-center rounded-[28px] border border-indigo-300/10 bg-gradient-to-br from-indigo-400/[0.12] to-indigo-400/[0.02] text-indigo-200">
                  <WorkflowIcon size={33} strokeWidth={1.5} />
                  <span className="absolute -right-2 -top-2 flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-[#171b28] text-indigo-200 shadow-lg">
                    <Plus size={16} />
                  </span>
                </div>
                <h3 className="mt-6 text-lg font-semibold tracking-tight text-zinc-100">
                  A clearer way to work starts here
                </h3>
                <p className="mt-2 max-w-md text-sm leading-6 text-zinc-500">
                  Add process notes on the left. FlowForge will turn them into an editable workflow diagram, an SOP, and a practical checklist — no chat thread to sift through.
                </p>
                <div className="mt-7 flex flex-wrap justify-center gap-2">
                  {["Visual process map", "Step-by-step SOP", "Ready-to-run checklist"].map((item) => (
                    <span
                      key={item}
                      className="rounded-full border border-white/[0.08] bg-white/[0.025] px-3 py-1.5 text-[11px] text-zinc-400"
                    >
                      {item}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setProcessText(initialProcess);
                    setError("");
                  }}
                  className="mt-7 inline-flex items-center gap-2 text-xs font-medium text-indigo-300 transition hover:text-indigo-200"
                >
                  Try the sample process <ArrowRight size={14} />
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

function TabButton({
  active,
  icon,
  label,
  onClick,
  count,
}: {
  active: boolean;
  icon: ReactNode;
  label: string;
  onClick: () => void;
  count?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-xs font-medium transition ${
        active
          ? "border-indigo-400 text-indigo-200"
          : "border-transparent text-zinc-500 hover:text-zinc-300"
      }`}
    >
      {icon}
      {label}
      {count && (
        <span className="rounded-full bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-zinc-400">
          {count}
        </span>
      )}
    </button>
  );
}

function WorkflowNodeCard({
  node,
  index,
  onChange,
}: {
  node: WorkflowNode;
  index: number;
  onChange: (updates: Partial<WorkflowNode>) => void;
}) {
  const style = {
    start: {
      label: "Start",
      icon: <Sparkles size={14} />,
      color: "border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-200",
    },
    action: {
      label: "Action",
      icon: <WorkflowIcon size={14} />,
      color: "border-indigo-400/20 bg-indigo-400/[0.06] text-indigo-200",
    },
    decision: {
      label: "Decision",
      icon: <GitBranch size={14} />,
      color: "border-amber-300/20 bg-amber-300/[0.06] text-amber-100",
    },
    end: {
      label: "Outcome",
      icon: <CheckCircle2 size={14} />,
      color: "border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-200",
    },
  }[node.kind];

  return (
    <article className="rounded-xl border border-white/[0.08] bg-[#0c0f17] p-4 transition hover:border-white/[0.13] sm:p-5">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.06] bg-[#151925] text-xs font-semibold text-zinc-400">
          {String(index + 1).padStart(2, "0")}
        </span>
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[10px] font-medium ${style.color}`}>
              {style.icon}
              {style.label}
            </span>
            {node.owner && (
              <span className="rounded-md bg-white/[0.04] px-2 py-1 text-[10px] text-zinc-500">
                Owner · {node.owner}
              </span>
            )}
          </div>
          <input
            aria-label={`Workflow step ${index + 1} title`}
            value={node.title}
            maxLength={90}
            onChange={(event) => onChange({ title: event.target.value })}
            className="w-full border-0 bg-transparent p-0 text-sm font-semibold text-zinc-100 outline-none placeholder:text-zinc-600 focus:ring-0"
          />
          <textarea
            aria-label={`Workflow step ${index + 1} description`}
            value={node.description}
            maxLength={420}
            rows={2}
            onChange={(event) => onChange({ description: event.target.value })}
            className="mt-2 w-full resize-y border-0 bg-transparent p-0 text-xs leading-5 text-zinc-400 outline-none focus:ring-0"
          />
          {node.outcomes && node.outcomes.length > 0 && (
            <div className="relative mt-3 grid gap-2 sm:grid-cols-2">
              <span className="absolute -top-2 left-1/4 right-1/4 hidden border-t border-dashed border-amber-300/20 sm:block" />
              {node.outcomes.map((outcome, outcomeIndex) => (
                <div
                  key={outcome}
                  className="relative flex items-center gap-2 rounded-lg border border-amber-300/15 bg-amber-300/[0.035] px-3 py-2"
                >
                  <span className="absolute -top-2 left-1/2 hidden h-2 border-l border-dashed border-amber-300/20 sm:block" />
                  <span className="rounded bg-amber-300/[0.08] px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-amber-200/70">
                    Path {outcomeIndex + 1}
                  </span>
                  <span className="text-[11px] text-amber-100/85">{outcome}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

function MetaPill({ label, value }: { label: string; value: string }) {
  return (
    <span className="rounded-md bg-white/[0.04] px-2 py-1 text-[10px] text-zinc-400">
      {label} · {value}
    </span>
  );
}
