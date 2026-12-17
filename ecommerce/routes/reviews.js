const express = require("express");
const router = express.Router();
const reviewController = require("../controllers/reviewController");
const { verifyToken } = require("../middleware/auth");

router.post("/create", verifyToken, reviewController.createReview);
router.get("/retrieve/all", verifyToken, reviewController.getReviews);
router.get("/retrieve/:id", verifyToken, reviewController.getOwnReview);
router.put("/update/:id", verifyToken, reviewController.updateReview);

module.exports = router;
