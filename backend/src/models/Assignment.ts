import mongoose, { Schema, model, type InferSchemaType } from "mongoose";

const questionTypeSchema = new Schema(
  {
    type: { type: String, required: true, trim: true },
    count: { type: Number, required: true, min: 1 },
    marksPer: { type: Number, required: true, min: 0 }
  },
  { _id: false }
);

const generatedPaperSchema = new Schema(
  {
    sections: { type: [Schema.Types.Mixed], default: [] },
    studentInfoFields: { type: [Schema.Types.Mixed], default: [] }
  },
  { _id: false, strict: false }
);

const assignmentSchema = new Schema(
  {
    userId: { type: String, trim: true },
    title: { type: String, required: true, trim: true },
    subject: { type: String, required: true, trim: true },
    class: { type: String, required: true, trim: true },
    dueDate: { type: Date, required: true },
    questionTypes: { type: [questionTypeSchema], required: true, default: [] },
    additionalInstructions: { type: String, default: "", trim: true },
    uploadedFileUrl: { type: String, trim: true },
    // The upload's text, kept so a regenerate can reuse it. Never sent to the browser.
    referenceText: { type: String, default: "", select: false },
    status: {
      type: String,
      enum: ["pending", "processing", "completed", "failed"],
      default: "pending",
      required: true
    },
    jobId: { type: String, default: "", trim: true },
    generatedPaper: { type: generatedPaperSchema, default: () => ({}) }
  },
  { timestamps: true }
);

export type AssignmentStatus = "pending" | "processing" | "completed" | "failed";
export type Assignment = InferSchemaType<typeof assignmentSchema>;

export const AssignmentModel =
  mongoose.models.Assignment || model("Assignment", assignmentSchema);
