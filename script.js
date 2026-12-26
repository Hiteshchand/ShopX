let cart = [];
let wishlist = [];
let allProducts = [];
let currentCategory = "all";

// Backend Reviews Cache
let productReviews = {};
let productRatings = {};

// Safe HTML text
function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

// Product unique key
function getProductKey(product) {
    return String(product.id ?? product.name);
}

// Load reviews from backend database
async function loadProductReviews(productId) {
    try {
        const response = await fetch(`/api/reviews/${productId}`);

        if (!response.ok) {
            throw new Error("Reviews could not be loaded.");
        }

        const reviews = await response.json();

        productReviews[String(productId)] = reviews;

        return reviews;
    } catch (error) {
        console.error("Review loading error:", error);
        return [];
    }
}

// Load product rating from backend
async function loadProductRating(productId) {
    try {
        const response = await fetch(`/api/reviews/${productId}/rating`);

        if (!response.ok) {
            throw new Error("Rating could not be loaded.");
        }

        const rating = await response.json();

        productRatings[String(productId)] = {
            average: Number(rating.average || 0).toFixed(1),
            count: Number(rating.count || 0)
        };

        return productRatings[String(productId)];
    } catch (error) {
        console.error("Rating loading error:", error);

        productRatings[String(productId)] = {
            average: "0.0",
            count: 0
        };

        return productRatings[String(productId)];
    }
}

// Get product rating
function getProductRating(product) {
    return productRatings[getProductKey(product)] || {
        average: "0.0",
        count: 0
    };
}

// Load products from backend database
async function loadProducts() {
    const container = document.getElementById("product-container");

    try {
        if (container) {
            container.innerHTML = "<p>Loading products...</p>";
        }

        const response = await fetch("/api/products");

        if (!response.ok) {
            throw new Error("Products could not be loaded.");
        }

        allProducts = await response.json();

        // Load ratings for every product
        await Promise.all(
            allProducts.map(product =>
                loadProductRating(product.id)
            )
        );

        renderProducts();

    } catch (error) {
        console.error("Products load error:", error);

        if (container) {
            container.innerHTML = `
                <p>Unable to load products.
                Please start the ShopX backend server.</p>
            `;
        }
    }
}

// Display products dynamically
function renderProducts() {
    const container = document.getElementById("product-container");

    if (!container) return;

    container.innerHTML = "";

    let filteredProducts = allProducts.filter(product => {
        const name = String(product.name).toLowerCase();
        const category = String(product.category).toLowerCase();

        const search = document.getElementById("search-input")
            ?.value.toLowerCase() || "";

        const matchesSearch =
            name.includes(search) || category.includes(search);

        const matchesCategory =
            currentCategory === "all" ||
            category === currentCategory.toLowerCase();

        return matchesSearch && matchesCategory;
    });

    const sortValue =
        document.getElementById("sort-price")?.value || "default";

    if (sortValue === "low") {
        filteredProducts.sort(
            (a, b) => Number(a.price) - Number(b.price)
        );
    }

    if (sortValue === "high") {
        filteredProducts.sort(
            (a, b) => Number(b.price) - Number(a.price)
        );
    }

    if (filteredProducts.length === 0) {
        container.innerHTML = "<p>No products found.</p>";
        return;
    }

    filteredProducts.forEach(product => {
        const card = document.createElement("div");

        card.className = "product-card";
        card.dataset.category = product.category;

        const rating = getProductRating(product);

        card.innerHTML = `
            ${product.image ? `
                <div class="product-image">
                    <img
                        src="${escapeHTML(product.image)}"
                        alt="${escapeHTML(product.name)}"
                    >
                </div>
            ` : ""}

            <h3>${escapeHTML(product.name)}</h3>

            <p>Category: ${escapeHTML(product.category)}</p>

            ${product.description ? `
                <p>${escapeHTML(product.description)}</p>
            ` : ""}

            <h4>
                ₹${Number(product.price).toLocaleString("en-IN")}
            </h4>

            <div class="product-rating">
                ⭐ ${rating.average}
                <span>(${rating.count} reviews)</span>
            </div>

            <button class="details-btn">View Details</button>

            <button class="add-cart-btn">Add to Cart</button>

            <button class="wishlist-btn">❤️ Wishlist</button>
        `;

        // View Product Details
        card.querySelector(".details-btn").addEventListener("click", () => {
            showProductDetails(product);
        });

        // Add to Cart
        card.querySelector(".add-cart-btn").addEventListener("click", () => {
            addToCart(product.name, Number(product.price));
        });

        // Add to Wishlist
        card.querySelector(".wishlist-btn").addEventListener("click", () => {
            addToWishlist(product.name);
        });

        container.appendChild(card);
    });
}

// Show Product Details Popup
async function showProductDetails(product) {
    const modal = document.getElementById("product-modal");
    const content = document.getElementById("product-details-content");

    if (!modal || !content) {
        alert("Product details popup is missing from index.html.");
        return;
    }

    // Show modal immediately
    modal.style.display = "flex";

    content.innerHTML = `
        <h2>${escapeHTML(product.name)}</h2>
        <p>Loading product reviews...</p>
    `;

    // Fetch reviews and latest rating from backend
    const reviews = await loadProductReviews(product.id);
    const rating = await loadProductRating(product.id);

    content.innerHTML = `
        ${product.image ? `
            <img
                src="${escapeHTML(product.image)}"
                alt="${escapeHTML(product.name)}"
                style="width:100%;max-height:300px;object-fit:contain;"
            >
        ` : ""}

        <h2>${escapeHTML(product.name)}</h2>

        <p>Category: ${escapeHTML(product.category)}</p>

        <p>
            ${escapeHTML(
                product.description || "Premium quality product."
            )}
        </p>

        <h2>
            ₹${Number(product.price).toLocaleString("en-IN")}
        </h2>

        <h3>⭐ ${rating.average} / 5</h3>

        <p>${rating.count} Customer Reviews</p>

        <button id="details-add-cart">Add to Cart</button>

        <button id="details-buy-now">Buy Now</button>

        <hr style="margin:25px 0;">

        <h3>Write a Review</h3>

        <form id="review-form">

            <label>Your Rating</label>

            <select id="review-rating" required>
                <option value="5">5 - Excellent ⭐⭐⭐⭐⭐</option>
                <option value="4">4 - Very Good ⭐⭐⭐⭐</option>
                <option value="3">3 - Good ⭐⭐⭐</option>
                <option value="2">2 - Fair ⭐⭐</option>
                <option value="1">1 - Poor ⭐</option>
            </select>

            <textarea
                id="review-comment"
                placeholder="Write your review..."
                required
                maxlength="500"
            ></textarea>

            <button type="submit">Submit Review</button>

        </form>

        <h3 style="margin-top:25px;">Customer Reviews</h3>

        <div id="reviews-list">
            ${reviews.length ? reviews.map(review => `
                <div class="review-item">
                    <strong>
                        ${"⭐".repeat(Number(review.rating))}
                    </strong>

                    <p>${escapeHTML(review.comment)}</p>

                    <small>
                        ${escapeHTML(review.created_at || "")}
                    </small>
                </div>
            `).join("") : "<p>No reviews yet. Be the first!</p>"}
        </div>
    `;

    // Add to Cart
    document.getElementById("details-add-cart").onclick = () => {
        addToCart(product.name, Number(product.price));
        closeProductDetails();
    };

    // Buy Now
    document.getElementById("details-buy-now").onclick = () => {
        addToCart(product.name, Number(product.price));
        closeProductDetails();

        const checkoutSection = document.getElementById("checkout");

        if (checkoutSection) {
            checkoutSection.scrollIntoView({
                behavior: "smooth"
            });
        } else {
            document.getElementById("cart")?.scrollIntoView({
                behavior: "smooth"
            });
        }
    };

    // Submit Review to Backend Database
    document.getElementById("review-form").onsubmit = async event => {
        event.preventDefault();

        const ratingValue = Number(
            document.getElementById("review-rating").value
        );

        const comment = document
            .getElementById("review-comment")
            .value.trim();

        if (!comment) {
            alert("Please write a review!");
            return;
        }

        try {
            const submitButton = event.target.querySelector(
                'button[type="submit"]'
            );

            submitButton.disabled = true;
            submitButton.innerText = "Submitting...";

            const response = await fetch("/api/reviews", {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    productId: Number(product.id),
                    rating: ratingValue,
                    comment: comment
                })
            });

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.message || "Review submission failed."
                );
            }

            alert("Thank you! Your review has been saved.");

            // Refresh reviews and rating from database
            await loadProductReviews(product.id);
            await loadProductRating(product.id);

            renderProducts();

            // Refresh popup
            await showProductDetails(product);

        } catch (error) {
            console.error("Review submission error:", error);

            alert(
                error.message ||
                "Review could not be saved. Please try again."
            );
        }
    };
}

// Close Product Details
function closeProductDetails() {
    const modal = document.getElementById("product-modal");

    if (modal) {
        modal.style.display = "none";
    }
}

// Close Popup by clicking outside
document.addEventListener("click", function(event) {
    const modal = document.getElementById("product-modal");

    if (modal && event.target === modal) {
        closeProductDetails();
    }
});

// Add to Cart
function addToCart(name, price) {
    cart.push({
        name: name,
        price: Number(price)
    });

    updateCart();

    alert(name + " added to cart!");
}

// Update Cart
function updateCart() {
    const cartItems = document.getElementById("cart-items");

    if (!cartItems) return;

    let total = 0;

    cartItems.innerHTML = "";

    if (cart.length === 0) {
        cartItems.innerHTML = "<p>Your cart is empty.</p>";
    }

    cart.forEach((item, index) => {
        total += item.price;

        cartItems.innerHTML += `
            <div class="cart-item">
                <span>
                    ${escapeHTML(item.name)} -
                    ₹${Number(item.price).toLocaleString("en-IN")}
                </span>

                <button onclick="removeFromCart(${index})">
                    Remove
                </button>
            </div>
        `;
    });

    const cartTotal = document.getElementById("cart-total");
    const cartCount = document.getElementById("cart-count");

    if (cartTotal) {
        cartTotal.innerText = total.toLocaleString("en-IN");
    }

    if (cartCount) {
        cartCount.innerText = cart.length;
    }
}

// Remove from Cart
function removeFromCart(index) {
    cart.splice(index, 1);
    updateCart();
}

// Send Order to Backend
async function sendOrderToBackend(customer, items, total) {
    try {
        const response = await fetch("/api/orders", {
            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                customer: customer,
                items: items,
                total: total
            })
        });

        if (!response.ok) {
            throw new Error("Order saving failed.");
        }

        const result = await response.json();

        console.log("Backend Order:", result);

        return result;

    } catch (error) {
        console.error("Order Error:", error);
        return null;
    }
}

// Checkout
async function checkout() {
    if (cart.length === 0) {
        alert("Your cart is empty!");
        return;
    }

    const name =
        document.getElementById("customer-name").value.trim();

    const phone =
        document.getElementById("customer-phone").value.trim();

    const address =
        document.getElementById("customer-address").value.trim();

    if (!name || !phone || !address) {
        alert("Please fill all delivery details!");
        return;
    }

    if (!/^[0-9]{10}$/.test(phone)) {
        alert("Enter a valid 10 digit mobile number!");
        return;
    }

    const total = cart.reduce(
        (sum, item) => sum + Number(item.price),
        0
    );

    const result = await sendOrderToBackend(
        { name, phone, address },
        cart,
        total
    );

    if (!result || !result.order) {
        alert("Order could not be saved on server. Please try again.");
        return;
    }

    const orderMessage = document.getElementById("order-message");

    if (orderMessage) {
        orderMessage.innerHTML = `
            <h2>🎉 Order Placed Successfully!</h2>

            <p>Customer: ${escapeHTML(name)}</p>

            <p>Total Amount:
                ₹${total.toLocaleString("en-IN")}
            </p>

            <p>Thank you for shopping with ShopX!</p>
        `;

        orderMessage.scrollIntoView({
            behavior: "smooth"
        });
    }

    cart = [];

    updateCart();
}

// Search Products
function searchProducts() {
    renderProducts();
}

// Filter Category
function filterCategory(category) {
    currentCategory = category;

    const searchInput = document.getElementById("search-input");

    if (searchInput) {
        searchInput.value = "";
    }

    renderProducts();
}

// Sort Products
function sortProducts() {
    renderProducts();
}

// Wishlist
function addToWishlist(name) {
    if (wishlist.includes(name)) {
        alert("Already in Wishlist!");
        return;
    }

    wishlist.push(name);

    const wishlistItems = document.getElementById("wishlist-items");

    if (wishlistItems) {
        wishlistItems.innerHTML = wishlist.map(item =>
            `<p>❤️ ${escapeHTML(item)}</p>`
        ).join("");
    }

    alert(name + " added to Wishlist!");
}

// Demo Login
function loginUser(event) {
    event.preventDefault();

    document.getElementById("login-message").innerText =
        "Demo Login UI successful! Backend authentication is not connected yet.";
}

// Demo Signup
function showSignup() {
    document.getElementById("signup-form").innerHTML = `
        <h2>Create Account</h2>

        <input type="text" placeholder="Full Name">

        <input type="email" placeholder="Email Address">

        <input type="password" placeholder="Create Password">

        <button onclick="alert('Signup UI ready! Backend required for real registration.')">
            Sign Up
        </button>
    `;
}

// Start Website
document.addEventListener("DOMContentLoaded", () => {
    loadProducts();
    updateCart();
});