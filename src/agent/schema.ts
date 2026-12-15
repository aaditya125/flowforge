import { z } from "zod";

export const ClarificationSchema = z
  .object({
    questions: z
      .array(
        z
          .object({
            id: z.string().min(1).max(40),
            question: z.string().min(8).max(240),
            options: z.array(z.string().min(1).max(80)).min(2).max(6).optional(),
          })
          .strict(),
      )
      .min(2)
      .max(3),
  })
  .strict();

export const WorkflowNodeSchema = z
  .object({
    id: z.string().min(1).max(40),
    title: z.string().min(2).max(90),
    description: z.string().min(5).max(420),
    kind: z.enum(["start", "action", "decision", "end"]),
    owner: z.string().max(80).optional(),
    outcomes: z.array(z.string().min(1).max(80)).max(4).optional(),
  })
  .strict();

export const SopStepSchema = z
  .object({
    id: z.string().min(1).max(40),
    title: z.string().min(2).max(90),
    instructions: z.string().min(5).max(600),
    owner: z.string().max(80).optional(),
    frequency: z.string().max(80).optional(),
  })
  .strict();

export const ChecklistItemSchema = z
  .object({
    id: z.string().min(1).max(40),
    task: z.string().min(3).max(180),
    owner: z.string().max(80).optional(),
    doneWhen: z.string().min(3).max(180),
  })
  .strict();

export const WorkflowOutputSchema = z
  .object({
    title: z.string().min(3).max(100),
    summary: z.string().min(10).max(500),
    nodes: z.array(WorkflowNodeSchema).min(3).max(10),
    sopSteps: z.array(SopStepSchema).min(3).max(12),
    checklist: z.array(ChecklistItemSchema).min(3).max(14),
    assumptions: z.array(z.string().min(3).max(200)).max(8),
  })
  .strict();

export const WorkflowSchema = WorkflowOutputSchema.superRefine((workflow, context) => {
    workflow.nodes.forEach((node, index) => {
      if (node.kind === "decision" && (!node.outcomes || node.outcomes.length < 2)) {
        context.addIssue({
          code: "custom",
          message: "Decision nodes must include at least two outcomes.",
          path: ["nodes", index, "outcomes"],
        });
      }
    });

    if (workflow.nodes[0]?.kind !== "start") {
      context.addIssue({
        code: "custom",
        message: "The workflow must begin with a start node.",
        path: ["nodes", 0, "kind"],
      });
    }

    if (workflow.nodes[workflow.nodes.length - 1]?.kind !== "end") {
      context.addIssue({
        code: "custom",
        message: "The workflow must end with an end node.",
        path: ["nodes", workflow.nodes.length - 1, "kind"],
      });
    }

    const ids = [
      ...workflow.nodes.map((item) => item.id),
      ...workflow.sopSteps.map((item) => item.id),
      ...workflow.checklist.map((item) => item.id),
    ];
    if (new Set(ids).size !== ids.length) {
      context.addIssue({
        code: "custom",
        message: "Workflow, SOP, and checklist item IDs must be unique.",
      });
    }
  });

export type Clarification = z.infer<typeof ClarificationSchema>;
export type WorkflowNode = z.infer<typeof WorkflowNodeSchema>;
export type SopStep = z.infer<typeof SopStepSchema>;
export type ChecklistItem = z.infer<typeof ChecklistItemSchema>;
export type Workflow = z.infer<typeof WorkflowSchema>;
