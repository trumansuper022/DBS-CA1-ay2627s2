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

// Route/query IDs arrive as strings. Reject malformed PostgreSQL integer IDs.
const isValidId = (value) => typeof value === "string" && /^[1-9]\d*$/.test(value)
  && Number(value) <= 2147483647;

const getReviews = async (req, res) => {
  const { productId } = req.query;
  if (productId !== undefined && !isValidId(productId)) {
    return res.status(400).json({ success: false, message: "Invalid product ID." });
  }
  try {
    const reviews = await reviewModel.getReviews(req.user.id, productId === undefined ? null : Number(productId));
    res.json({ success: true, reviews });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Unable to load reviews. Please try again later." });
  }
};

const getOwnReview = async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid review ID." });
  }
  try {
    const review = await reviewModel.getOwnReview(req.user.id, Number(req.params.id));
    if (!review) {
      return res.status(404).json({ success: false, message: "Review not found or you do not own it." });
    }
    res.json({ success: true, review });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Unable to load review. Please try again later." });
  }
};

const updateReview = async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid review ID." });
  }
  const { rating, reviewText } = req.body || {};
  if ((rating != null && !Number.isInteger(rating)) ||
      (reviewText != null && typeof reviewText !== "string")) {
    return res.status(400).json({ success: false, message: "Rating must be a whole number, and review text must be text." });
  }
  try {
    const reviewId = await reviewModel.updateReview(req.user.id, Number(req.params.id), rating, reviewText);
    res.json({ success: true, message: "Review updated successfully.", reviewId });
  } catch (err) {
    if (err.code === "P0001" || err.code === "P0002") {
      return res.status(err.code === "P0002" ? 404 : 400).json({ success: false, message: err.message });
    }
    if (err.code === "22003") {
      return res.status(400).json({ success: false, message: "Rating is too large." });
    }
    console.error(err);
    res.status(500).json({ success: false, message: "Unable to update review. Please try again later." });
  }
};

module.exports = { createReview, getReviews, getOwnReview, updateReview };
