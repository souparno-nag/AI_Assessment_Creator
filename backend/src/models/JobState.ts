import mongoose, { Schema, model, type InferSchemaType } from "mongoose";

const jobStateSchema = new Schema(
  {
    jobId: { type: String, required: true, unique: true, index: true, trim: true },
    assignmentId: {
      type: Schema.Types.ObjectId,
      ref: "Assignment",
      required: true,
      index: true
    },
    status: {
      type: String,
      enum: ["pending", "processing", "completed", "failed"],
      default: "pending",
      required: true
    },
    progress: { type: Number, default: 0, min: 0, max: 100 },
    message: { type: String, default: "", trim: true },
    error: { type: String, default: "", trim: true }
  },
  { timestamps: true }
);

export type JobState = InferSchemaType<typeof jobStateSchema>;

export const JobStateModel =
  mongoose.models.JobState || model("JobState", jobStateSchema);
