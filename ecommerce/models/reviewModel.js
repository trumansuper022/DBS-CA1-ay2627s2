const { query } = require("../config/database");

const createReview = async (memberId, productId, rating, reviewText) => {
  const result = await query(
    "SELECT public.create_review($1::integer, $2::integer, $3::integer, $4::text) AS review_id",
    [memberId, productId, rating, reviewText]
  );
  // The existing database helper converts review_id to reviewId.
  return result.rows[0].reviewId;
};

module.exports = { createReview };
