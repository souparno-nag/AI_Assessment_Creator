import { randomUUID } from "node:crypto";
import cors from "cors";
import express from "express";
import mongoose from "mongoose";
import multer from "multer";
import { ZodError } from "zod";
import { env } from "./env.js";
import { parseAssignmentForm } from "./lib/assignmentValidation.js";
import { extractUploadedText } from "./lib/pdf.js";
import { AssignmentModel } from "./models/Assignment.js";
import { JobStateModel } from "./models/JobState.js";
import {
  createGeneratePaperQueue,
  type PaperQueue
} from "./queues/generatePaperQueue.js";

const upload = multer({ dest: "uploads/" });

// Malformed ids are treated as "not found" instead of letting Mongoose throw a CastError (500).
async function findAssignment(id: string) {
  return mongoose.isObjectIdOrHexString(id) ? AssignmentModel.findById(id) : null;
}

/** Only a paper that has finished, either way, can be written again. */
const FINISHED_STATUSES = ["completed", "failed"];
const isFinished = (status: unknown) => FINISHED_STATUSES.includes(String(status));
const inFlightError = "This paper is still being written";

type AppOptions = {
  queue?: PaperQueue;
};

export function createApp(options: AppOptions = {}) {
  const app = express();
  const queue = options.queue ?? createGeneratePaperQueue();

  app.use(cors({ origin: env.frontendUrl }));
  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "ai-assessment-creator-backend"
    });
  });

  app.post("/api/assignments", upload.single("file"), async (req, res, next) => {
    try {
      const input = parseAssignmentForm(req.body);
      const extractedText = await extractUploadedText(req.file);
      // The job id is chosen up front so the assignment and its JobState exist
      // before the job is queued; otherwise a fast worker could write JobState first.
      const jobId = randomUUID();
      const assignment = await AssignmentModel.create({
        title: input.title || `${input.subject} ${input.class} Assignment`,
        subject: input.subject,
        class: input.class,
        dueDate: input.dueDate,
        questionTypes: input.questionTypes,
        additionalInstructions: input.additionalInstructions,
        uploadedFileUrl: req.file?.path,
        referenceText: extractedText,
        status: "pending",
        jobId
      });
      await JobStateModel.create({
        jobId,
        assignmentId: assignment._id,
        status: "pending",
        progress: 0,
        message: "Generation job queued"
      });

      try {
        await queue.add(
          "generatePaper",
          { assignmentId: assignment.id, extractedText },
          { jobId }
        );
      } catch (error) {
        await AssignmentModel.findByIdAndUpdate(assignment._id, {
          status: "failed"
        });
        await JobStateModel.findOneAndUpdate(
          { jobId },
          {
            status: "failed",
            progress: 100,
            message: "Could not queue generation job",
            error: error instanceof Error ? error.message : String(error)
          }
        );
        throw error;
      }

      res.status(201).json({
        assignmentId: assignment.id,
        jobId
      });
    } catch (error) {
      next(error);
    }
  });

  // Writes the same paper again: a new job on the same assignment, from the stored brief and
  // reference text. The old paper stays until the new job replaces it, so a failed run loses nothing.
  app.post("/api/assignments/:id/regenerate", async (req, res, next) => {
    try {
      const assignment = await findAssignment(req.params.id);

      if (!assignment) {
        res.status(404).json({ error: "Assignment not found" });
        return;
      }

      if (!isFinished(assignment.status)) {
        res.status(409).json({ error: inFlightError });
        return;
      }

      const jobId = randomUUID();
      await JobStateModel.create({
        jobId,
        assignmentId: assignment._id,
        status: "pending",
        progress: 0,
        message: "Generation job queued"
      });

      // Conditional on the status, so two requests at once can't both start a run.
      const restarted = await AssignmentModel.findOneAndUpdate(
        { _id: assignment._id, status: { $in: FINISHED_STATUSES } },
        { status: "pending", jobId },
        { new: true }
      ).select("+referenceText");

      if (!restarted) {
        await JobStateModel.deleteOne({ jobId });
        res.status(409).json({ error: inFlightError });
        return;
      }

      try {
        await queue.add(
          "generatePaper",
          { assignmentId: assignment.id, extractedText: restarted.referenceText ?? "" },
          { jobId }
        );
      } catch (error) {
        await AssignmentModel.findByIdAndUpdate(assignment._id, {
          status: "failed"
        });
        await JobStateModel.findOneAndUpdate(
          { jobId },
          {
            status: "failed",
            progress: 100,
            message: "Could not queue generation job",
            error: error instanceof Error ? error.message : String(error)
          }
        );
        throw error;
      }

      res.status(202).json({
        assignmentId: assignment.id,
        jobId
      });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/assignments/:id/status", async (req, res, next) => {
    try {
      const assignment = await findAssignment(req.params.id);

      if (!assignment) {
        res.status(404).json({ error: "Assignment not found" });
        return;
      }

      const jobState = assignment.jobId
        ? await JobStateModel.findOne({ jobId: assignment.jobId })
        : null;

      res.json({
        assignmentId: assignment._id,
        status: assignment.status,
        progress: jobState?.progress ?? 0,
        message: jobState?.message ?? "",
        error: jobState?.error ?? ""
      });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/assignments/:id/output", async (req, res, next) => {
    try {
      const assignment = await findAssignment(req.params.id);

      if (!assignment) {
        res.status(404).json({ error: "Assignment not found" });
        return;
      }

      res.json({
        assignmentId: assignment._id,
        status: assignment.status,
        generatedPaper: assignment.generatedPaper
      });
    } catch (error) {
      next(error);
    }
  });

  app.use(
    (
      error: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (error instanceof ZodError) {
        res
          .status(400)
          .json({ error: "Invalid assignment payload", issues: error.issues });
        return;
      }

      console.error(error);
      res.status(500).json({ error: "Internal server error" });
    }
  );

  return app;
}
