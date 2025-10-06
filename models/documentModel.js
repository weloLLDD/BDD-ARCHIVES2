import mongoose from "mongoose";

const historySchema = mongoose.Schema(
  {
    action: { type: String, required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    date: { type: Date, default: Date.now },
  },
  { _id: false }
);

const documentSchema = mongoose.Schema(
  {
    title: { type: String, required: true },
    description: { type: String },
    type: { type: String, default: "Autre" },
    fileUrl: { type: String, required: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    history: [historySchema],
    isDeleted: { type: Boolean, default: false }, // ✅ Document marqué comme supprimé
  },
  { timestamps: true }
);

// ✅ Index utiles pour recherche + pagination
documentSchema.index({ type: 1 });        // Pour filtrer par type
documentSchema.index({ createdAt: 1 });  // Pour filtrer/sort par date

const Document = mongoose.model("Document", documentSchema);
export default Document;
