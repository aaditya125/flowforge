import { createOpenAI } from "@ai-sdk/openai";
import { generateText, Output } from "ai";
import {
  ClarificationSchema,
  WorkflowOutputSchema,
  WorkflowSchema,
  type Clarification,
  type Workflow,
} from "./schema";
import { clarificationPrompt, workflowPrompt } from "./prompts";

const MODEL = "gpt-4o-mini";
const GENERATION_TIMEOUT_MS = 45_000;

export async function createClarifications(
  processText: string,
): Promise<Clarification> {
  if (!process.env.OPENAI_API_KEY) {
    return {
      questions: [
        {
          id: "owner",
          question: "Who is primarily responsible for moving this process forward?",
        },
        {
          id: "approval",
          question: "Does this process need an approval or review before it is complete?",
          options: ["Yes, an approval is required", "No approval is required", "It depends"],
        },
        {
          id: "exceptions",
          question: "What should happen when a required detail or item is missing?",
        },
      ],
    };
  }

  const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const result = await generateText({
    model: openai(MODEL),
    output: Output.object({ schema: ClarificationSchema }),
    prompt: clarificationPrompt(processText),
    abortSignal: AbortSignal.timeout(GENERATION_TIMEOUT_MS),
  });

  return ClarificationSchema.parse(result.output);
}

export async function buildWorkflow(
  processText: string,
  clarifications: Array<{ question: string; answer: string }>,
): Promise<Workflow> {
  if (!process.env.OPENAI_API_KEY) {
    return createMockWorkflow(processText, clarifications);
  }

  const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const result = await generateText({
    model: openai(MODEL),
    output: Output.object({ schema: WorkflowOutputSchema }),
    prompt: workflowPrompt(processText, clarifications),
    abortSignal: AbortSignal.timeout(GENERATION_TIMEOUT_MS),
  });

  return WorkflowSchema.parse(result.output);
}

function createMockWorkflow(
  processText: string,
  clarifications: Array<{ question: string; answer: string }>,
): Workflow {
  const firstLine =
    processText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean)
      ?.replace(/[.!?].*$/, "")
      .slice(0, 60) || "Documented process";
  const ownerAnswer = clarifications.find(({ question }) =>
    /responsible|owner/i.test(question),
  )?.answer;
  const approvalAnswer = clarifications.find(({ question }) =>
    /approval|review/i.test(question),
  )?.answer;
  const owner = ownerAnswer && !/not sure|unknown|n\/a/i.test(ownerAnswer) ? ownerAnswer : undefined;
  const approvalNeeded = approvalAnswer && /yes|depends/i.test(approvalAnswer);

  const nodes: Workflow["nodes"] = [
    {
      id: "start",
      title: "Receive the request",
      description: "Capture the request and confirm the information needed to begin.",
      kind: "start",
    },
    {
      id: "review",
      title: "Review the details",
      description: "Check the submitted information against the requirements in the source notes.",
      kind: "action",
      ...(owner ? { owner } : {}),
    },
  ];

  if (approvalNeeded) {
    nodes.push({
      id: "approval",
      title: "Approval required?",
      description: "Route the completed work for review before marking the process complete.",
      kind: "decision",
      outcomes: ["Approved", "Changes requested"],
    });
  }

  nodes.push(
    {
      id: "complete",
      title: "Record the outcome",
      description: "Save the result and notify the people involved that the process is complete.",
      kind: "action",
    },
    {
      id: "end",
      title: "Process complete",
      description: "The outcome is recorded and the relevant people have been notified.",
      kind: "end",
    },
  );

  const workflow = {
    title: `${firstLine} workflow`,
    summary:
      "A clear starting point, review, and completion path based on the notes provided. Update the editable steps to match your team's exact tools and policies.",
    nodes,
    sopSteps: [
      {
        id: "sop-capture",
        title: "Capture the request",
        instructions:
          "Record the request and collect the details described in the source notes. Follow up for missing information before proceeding.",
        ...(owner ? { owner } : {}),
      },
      {
        id: "sop-review",
        title: "Review against requirements",
        instructions:
          "Compare the submitted information with the process requirements. Resolve gaps or exceptions using the guidance supplied by the process owner.",
      },
      ...(approvalNeeded
        ? [
            {
              id: "sop-approval",
              title: "Obtain the required approval",
              instructions:
                "Send the reviewed work to the designated approver. If changes are requested, update the work and resubmit it before continuing.",
            },
          ]
        : []),
      {
        id: "sop-record",
        title: "Record and communicate the outcome",
        instructions:
          "Save the outcome in the team's agreed location and notify the relevant people that the process is complete.",
      },
    ],
    checklist: [
      {
        id: "check-request",
        task: "Capture the request and required details",
        ...(owner ? { owner } : {}),
        doneWhen: "The request and required information are recorded.",
      },
      {
        id: "check-review",
        task: "Review the request for missing or inconsistent information",
        doneWhen: "All identified gaps have an agreed next step.",
      },
      ...(approvalNeeded
        ? [
            {
              id: "check-approval",
              task: "Obtain and record the required approval",
              doneWhen: "The approver's decision is recorded and any requested changes are addressed.",
            },
          ]
        : []),
      {
        id: "check-close",
        task: "Record the outcome and notify relevant people",
        doneWhen: "The outcome is saved and stakeholders have been notified.",
      },
    ],
    assumptions: [
      "The exact tools and storage location were not specified in the source notes.",
      "The process owner should confirm how exceptions are handled before rollout.",
    ],
  };

  return WorkflowSchema.parse(workflow);
}
