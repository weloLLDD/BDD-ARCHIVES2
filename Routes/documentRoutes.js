import express from "express";
import multer from "multer";
import cloudinary from "../cloudinary_temp.js";
import Document from "../models/documentModel.js";
import { protect } from "../middleware/AuthMiddleware.js";

const documentRouter = express.Router();
const storage = multer.memoryStorage();
const upload = multer({ storage });

// ➕ Ajouter un document PDF
documentRouter.post("/add", protect, upload.single("file"), async (req, res) => {
  try {
    const { title, description, type } = req.body;
    const file = req.file;

    if (!file) return res.status(400).json({ message: "Aucun fichier fourni" });

    const streamUpload = () =>
      new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { resource_type: "raw", folder: "archives_pdf" },
          (error, result) => (result ? resolve(result) : reject(error))
        );
        stream.end(file.buffer);
      });

    const result = await streamUpload();

    const newDoc = new Document({
      title,
      description,
      type: type || "Autre",
      fileUrl: result.secure_url,
      owner: req.user._id,
      history: [{ action: "upload", user: req.user._id, date: new Date() }],
    });

    await newDoc.save();
    res.status(201).json({ message: "Document enregistré", document: newDoc });
  } catch (err) {
    console.error("Erreur /add :", err);
    res.status(500).json({ message: "Erreur serveur", error: err.message });
  }
});

// 🔹 Lister documents avec pagination et filtres
documentRouter.get("/", protect, async (req, res) => {
  try {
    let { page = 1, pageSize = 10, searchTerm, type, year } = req.query;
    page = Number(page);
    pageSize = Number(pageSize);

    const filter = { isDeleted: false };

    // Filtre par rôle : si pas admin, l’utilisateur ne voit que ses documents
    if (!req.user.isAdmin) filter.owner = req.user._id;

    // 🔍 Recherche
    if (searchTerm) {
      filter.$or = [
        { title: { $regex: searchTerm, $options: "i" } },
        { description: { $regex: searchTerm, $options: "i" } },
        { type: { $regex: searchTerm, $options: "i" } },
      ];
    }

    // 🔍 Filtre par type
    if (type && type !== "Tous") filter.type = type;

    // 🔍 Filtre par année
    if (year) {
      const start = new Date(`${year}-01-01`);
      const end = new Date(`${Number(year) + 1}-01-01`);
      filter.createdAt = { $gte: start, $lt: end };
    }

    const totalDocuments = await Document.countDocuments(filter);
    const documents = await Document.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .populate("owner", "name email")
      .populate("history.user", "name email");

    const totalPages = Math.ceil(totalDocuments / pageSize);

    res.status(200).json({ documents, page, pages: totalPages, totalDocuments });
  } catch (err) {
    console.error("Erreur /api/documents :", err);
    res.status(500).json({ message: "Erreur serveur", error: err.message });
  }
});

// 🔹 Consultation d’un document (ajoute action "consult")
documentRouter.get("/:id", protect, async (req, res) => {
  try {
    const doc = await Document.findById(req.params.id).populate("owner", "name email");
    if (!doc) return res.status(404).json({ message: "Document non trouvé" });

    // Autorisation : propriétaire ou admin
    if (!req.user.isAdmin && !doc.owner._id.equals(req.user._id)) {
      return res.status(403).json({ message: "Accès refusé" });
    }

    // Ajouter action consult
    doc.history.push({ action: "consult", user: req.user._id, date: new Date() });
    await doc.save();

    res.json(doc);
  } catch (err) {
    res.status(500).json({ message: "Erreur serveur", error: err.message });
  }
});

// 🔹 Mettre à jour un document
documentRouter.put("/:id", protect, async (req, res) => {
  try {
    const { title, description, type } = req.body;
    const doc = await Document.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: "Document non trouvé" });

    // Autorisation
    if (!req.user.isAdmin && !doc.owner.equals(req.user._id)) {
      return res.status(403).json({ message: "Accès refusé" });
    }

    if (title) doc.title = title;
    if (description) doc.description = description;
    if (type) doc.type = type;

    doc.history.push({ action: "update", user: req.user._id, date: new Date() });
    await doc.save();

    res.json({ message: "Document mis à jour", document: doc });
  } catch (err) {
    res.status(500).json({ message: "Erreur serveur", error: err.message });
  }
});

// 🔹 Supprimer un document (soft delete)
documentRouter.delete("/:id", protect, async (req, res) => {
  try {
    const doc = await Document.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: "Document non trouvé" });

    // Autorisation
    if (!req.user.isAdmin && !doc.owner.equals(req.user._id)) {
      return res.status(403).json({ message: "Accès refusé" });
    }

    doc.history.push({ action: "delete", user: req.user._id, date: new Date() });

    if (!doc.isDeleted) {
      doc.isDeleted = true;
      await doc.save();
      return res.json({ message: "Document supprimé (soft delete)", document: doc });
    }

    return res.json({ message: "Document déjà supprimé", document: doc });
  } catch (err) {
    res.status(500).json({ message: "Erreur serveur", error: err.message });
  }
});

// 🔹 Historique d’un document
documentRouter.get("/:id/history", protect, async (req, res) => {
  try {
    const doc = await Document.findById(req.params.id).select("history title owner isDeleted");
    if (!doc) return res.status(404).json({ message: "Document non trouvé" });

    // Autorisation
    if (!req.user.isAdmin && !doc.owner.equals(req.user._id)) {
      return res.status(403).json({ message: "Accès refusé" });
    }

    res.json({ documentId: doc._id, title: doc.title, isDeleted: doc.isDeleted, history: doc.history });
  } catch (err) {
    res.status(500).json({ message: "Erreur serveur", error: err.message });
  }
});

// 🔹 Ajouter manuellement une action dans l’historique
documentRouter.post("/:id/history", protect, async (req, res) => {
  try {
    const doc = await Document.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: "Document non trouvé" });

    // Autorisation
    if (!req.user.isAdmin && !doc.owner.equals(req.user._id)) {
      return res.status(403).json({ message: "Accès refusé" });
    }

    const { action } = req.body;
    if (!action) return res.status(400).json({ message: "Action requise" });

    doc.history.push({ action, user: req.user._id, date: new Date() });
    await doc.save();

    res.json({ message: "Historique ajouté", history: doc.history });
  } catch (err) {
    res.status(500).json({ message: "Erreur serveur", error: err.message });
  }
});

// 🔹 Rapport des consultations
documentRouter.get("/rapport/consultations", protect, async (req, res) => {
  try {
    const docFilter = { isDeleted: false };
    if (!req.user.isAdmin) docFilter.owner = req.user._id;

    const documents = await Document.find(docFilter).populate("history.user", "name email").lean();

    const report = documents.map((doc) => {
      const consultActions = doc.history.filter((h) => h.action === "consult");
      const dernierConsultant =
        consultActions.length > 0
          ? consultActions[consultActions.length - 1].user?.name || "Utilisateur supprimé"
          : "Aucun";

      return {
        id: doc._id,
        titre: doc.title,
        consultations: consultActions.length,
        dernierConsultant,
      };
    });

    res.status(200).json(report);
  } catch (err) {
    console.error("Erreur rapport consultations :", err);
    res.status(500).json({ message: "Erreur serveur", error: err.message });
  }
});

export default documentRouter;
