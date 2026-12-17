document.addEventListener("DOMContentLoaded", async () => {
    const token = localStorage.getItem("token");
    if (!token) {
        window.location.href = "/auth/login";
        return;
    }
    document.getElementById("navUsername").textContent = localStorage.getItem("username") || "User";
    const reviewId = new URLSearchParams(window.location.search).get("id");
    const submitBtn = document.getElementById("submitBtn");
    const message = document.getElementById("message");
    const showMessage = (text, type) => {
        message.textContent = text;
        message.className = `message ${type}`;
    };
    submitBtn.disabled = true;
    if (!reviewId || !/^[1-9]\d*$/.test(reviewId) || Number(reviewId) > 2147483647) {
        showMessage("Please choose Edit Review from My Reviews.", "error");
        return;
    }
    // Load saved values from the server; do not trust localStorage for ownership.
    try {
        const res = await fetch(`/api/review/retrieve/${reviewId}`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            showMessage(data.message || "Unable to load review.", "error");
            return;
        }
        document.getElementById("productName").textContent = data.review.productName;
        document.getElementById("rating").value = data.review.rating;
        document.getElementById("reviewText").value = data.review.reviewText;
        submitBtn.disabled = false;
    } catch (err) {
        showMessage("Cannot load review. Please check your connection and try again.", "error");
        return;
    }
    document.getElementById("reviewForm").addEventListener("submit", async (event) => {
        event.preventDefault();
        if (submitBtn.disabled) return;
        submitBtn.disabled = true;
        submitBtn.textContent = "Saving...";
        try {
            const res = await fetch(`/api/review/update/${reviewId}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({
                    rating: Number(document.getElementById("rating").value),
                    reviewText: document.getElementById("reviewText").value,
                }),
            });
            const data = await res.json();
            showMessage(data.message || "Unable to update review.", res.ok && data.success ? "success" : "error");
        } catch (err) {
            showMessage("Cannot connect to the server. Please try again.", "error");
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = "Save Changes";
        }
    });
});
