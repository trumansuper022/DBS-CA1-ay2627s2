document.addEventListener("DOMContentLoaded", async () => {
    const token = localStorage.getItem("token");
    if (!token) {
        window.location.href = "/auth/login";
        return;
    }
    document.getElementById("navUsername").textContent = localStorage.getItem("username") || "User";
    const productId = new URLSearchParams(window.location.search).get("productId");
    const message = document.getElementById("message");
    const showMessage = (text, type) => {
        message.textContent = text;
        message.className = `message ${type}`;
    };
    document.getElementById("pageTitle").textContent = productId === null ? "My Reviews" : "Product Reviews";
    const list = document.getElementById("reviewList");
    list.replaceChildren();
    try {
        const url = "/api/review/retrieve/all" +
            (productId === null ? "" : `?productId=${encodeURIComponent(productId)}`);
        const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
        const data = await res.json();
        if (!res.ok || !data.success) {
            showMessage(data.message || "Unable to load reviews.", "error");
            return;
        }
        if (data.reviews.length === 0) {
            showMessage("No reviews found.", "");
            return;
        }
        message.className = "message hidden";
        for (const review of data.reviews) {
            const card = document.createElement("article");
            card.className = "product-card product-body";
            const addText = (tag, text) => {
                const element = document.createElement(tag);
                element.textContent = text;
                card.appendChild(element);
            };
            addText("h2", review.productName);
            addText("p", `${review.memberUsername} - ${review.rating}/5`);
            addText("p", review.reviewText);
            addText("small", `Updated: ${review.updatedAt}`);
            if (review.canEdit) {
                const edit = document.createElement("a");
                edit.href = `/review/update?id=${review.id}`;
                edit.textContent = "Edit Review";
                card.appendChild(edit);
            }
            list.appendChild(card);
        }
    } catch (err) {
        showMessage("Cannot load reviews. Please check your connection and try again.", "error");
    }
});
