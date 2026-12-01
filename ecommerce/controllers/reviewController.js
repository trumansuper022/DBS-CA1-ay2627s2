const reviewModel = require("../models/reviewModel");

const createReview = async (req, res) => {
  const { productId, rating, reviewText } = req.body || {};

  // Check JSON types only. PostgreSQL enforces all business rules.
  if (
    (productId != null && !Number.isInteger(productId)) ||
    (rating != null && !Number.isInteger(rating)) ||
    (reviewText != null && typeof reviewText !== "string")
  ) {
    return res.status(400).json({
      success: false,
      message: "Product ID and rating must be whole numbers, and review text must be text.",
    });
  }

  try {
    const reviewId = await reviewModel.createReview(req.user.id, productId, rating, reviewText);
    res.status(201).json({ success: true, message: "Review created successfully.", reviewId });
  } catch (err) {
    // P0001 is raised by the business validation in create_review().
    if (err.code === "P0001") {
      return res.status(400).json({ success: false, message: err.message });
    }
    if (err.code === "22003") {
      return res.status(400).json({ success: false, message: "Product ID or rating is too large." });
    }
    console.error(err);
    res.status(500).json({ success: false, message: "Unable to create review. Please try again later." });
  }
};

module.exports = { createReview };
