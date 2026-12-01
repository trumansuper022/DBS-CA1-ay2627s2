document.addEventListener("DOMContentLoaded", () => {
    const token = localStorage.getItem("token");
    if (!token) {
        window.location.href = "/auth/login";
        return;
    }
    const username = localStorage.getItem("username") || "User";
    document.getElementById("navUsername").textContent = username;

    const productId = Number(localStorage.getItem("selectedProductId"));
    const submitBtn = document.getElementById("submitBtn");
    const message = document.getElementById("message");
    const showMessage = (text, type) => {
        message.textContent = text;
        message.className = `message ${type}`;
    };

    if (!Number.isInteger(productId) || productId <= 0) {
        showMessage("Please choose a product using Write a Review on the Products page.", "error");
        submitBtn.disabled = true;
        return;
    }
    document.getElementById("productName").textContent =
        localStorage.getItem("selectedProductName") || `Product ${productId}`;

    document.getElementById("reviewForm").addEventListener("submit", async (event) => {
        event.preventDefault();
        if (submitBtn.disabled) return;
        submitBtn.disabled = true;
        submitBtn.textContent = "Submitting...";

        try {
            const res = await fetch("/api/review/create", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    productId,
                    rating: Number(document.getElementById("rating").value),
                    reviewText: document.getElementById("reviewText").value,
                }),
            });
            const data = await res.json();
            if (res.ok && data.success) {
                showMessage(data.message, "success");
            } else {
                showMessage(data.message || "Unable to create review. Please try again.", "error");
            }
        } catch (err) {
            showMessage("Cannot connect to the server. Please try again.", "error");
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = "Submit Review";
        }
    });
});
