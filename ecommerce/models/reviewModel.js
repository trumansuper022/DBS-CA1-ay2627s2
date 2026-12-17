const { query } = require("../config/database");

const createReview = async (memberId, productId, rating, reviewText) => {
  const result = await query(
    "SELECT public.create_review($1::integer, $2::integer, $3::integer, $4::text) AS review_id",
    [memberId, productId, rating, reviewText]
  );
  // The existing database helper converts review_id to reviewId.
  return result.rows[0].reviewId;
};

const getReviews = async (memberId, productId) => {
  // SQL returns timestamps as text so the existing key converter preserves them.
  const result = await query(
    "SELECT * FROM public.get_reviews($1::integer, $2::integer)",
    [memberId, productId]
  );
  return result.rows;
};

const getOwnReview = async (memberId, reviewId) => {
  const result = await query(
    "SELECT * FROM public.get_reviews($1::integer, NULL::integer) WHERE id = $2::integer",
    [memberId, reviewId]
  );
  return result.rows[0];
};

const updateReview = async (memberId, reviewId, rating, reviewText) => {
  const result = await query(
    "SELECT public.update_review($1::integer, $2::integer, $3::integer, $4::text) AS review_id",
    [memberId, reviewId, rating, reviewText]
  );
  return result.rows[0].reviewId;
};

module.exports = { createReview, getReviews, getOwnReview, updateReview };
