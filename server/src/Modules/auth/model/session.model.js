import mongoose from "mongoose";

const sessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    refreshToken: {
      type: String,
      required: true,
      select: false,
    },

    userAgent: String, // browser/device info

    ipAddress: String,

    expiresAt: {
      type: Date,
      required: true,
    },
  },
  { timestamps: true },
);

const Session =
  mongoose.models.Schema || mongoose.model("Session", sessionSchema);

export default Session;
