const express = require("express");
const Database = require("better-sqlite3");
const session = require("express-session");
const bcrypt = require("bcrypt");
const rateLimit = require("express-rate-limit");

const app = express();
const db = new Database("shopx.db");
const PORT = Number(process.env.PORT) || 3000;

const isProduction = process.env.NODE_ENV === "production";

// Production must use environment secrets
const SESSION_SECRET = process.env.SESSION_SECRET;
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

// Demo fallback only for local development
if (isProduction && (!SESSION_SECRET || !ADMIN_PASSWORD)) {
    throw new Error(
        "Production requires SESSION_SECRET and ADMIN_PASSWORD environment variables."
    );
}

if (!isProduction && !ADMIN_PASSWORD) {
    console.warn("Using demo admin password. Change it before deployment.");
}

// ================= DATABASE =================

db.pragma("foreign_keys = ON");

db.exec(`
    CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer TEXT,
        items TEXT,
        total REAL,
        status TEXT
    );

    CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        price REAL NOT NULL,
        category TEXT NOT NULL,
        image TEXT DEFAULT '',
        description TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL,
        rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
        comment TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(product_id) REFERENCES products(id)
    );
`);

// Demo products
const productCount = db.prepare(
    "SELECT COUNT(*) AS count FROM products"
).get().count;

if (productCount === 0) {
    const insertProduct = db.prepare(`
        INSERT INTO products (name, price, category, image, description)
        VALUES (?, ?, ?, ?, ?)
    `);

    insertProduct.run(
        "Headphones", 1499, "Electronics", "", "Premium headphones"
    );

    insertProduct.run(
        "Smart Watch", 2499, "Electronics", "", "Smart fitness watch"
    );

    insertProduct.run(
        "Sneakers", 1999, "Fashion", "", "Comfortable sneakers"
    );
}

// ================= SECURITY MIDDLEWARE =================

if (isProduction) {
    app.set("trust proxy", 1);
}

app.disable("x-powered-by");

app.use(express.json({
    limit: "20kb"
}));

app.use(express.urlencoded({
    extended: false,
    limit: "20kb"
}));

// ================= RATE LIMITING =================

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many login attempts. Try again in 15 minutes."
    }
});

const reviewLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many reviews submitted. Please try later."
    }
});

const orderLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many orders. Please try later."
    }
});

// ================= SESSION =================

app.use(session({
    name: "shopx.sid",
    secret: SESSION_SECRET || "local-shopx-session-secret-change-this",
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: isProduction,
        sameSite: "lax",
        maxAge: 60 * 60 * 1000
    }
}));

// ================= ADMIN CREDENTIALS =================

const adminUsername = ADMIN_USERNAME;
const adminPasswordHash = bcrypt.hashSync(
    ADMIN_PASSWORD || "ShopX@123",
    12
);

// ================= HELPER FUNCTIONS =================

function validId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

function validText(value, maxLength = 200) {
    return (
        typeof value === "string" &&
        value.trim().length > 0 &&
        value.trim().length <= maxLength
    );
}

function requireAdmin(req, res, next) {
    if (req.session && req.session.isAdmin === true) {
        return next();
    }

    res.status(401).json({
        success: false,
        message: "Admin login required"
    });
}

// ================= ADMIN DASHBOARD =================

app.get("/admin.html", (req, res) => {
    if (req.session && req.session.isAdmin === true) {
        return res.sendFile(__dirname + "/admin.html");
    }

    res.redirect("/admin-login.html");
});

// ================= ADMIN LOGIN =================

app.post("/api/admin/login", loginLimiter, async (req, res) => {
    try {
        const { username, password } = req.body;

        if (
            typeof username !== "string" ||
            typeof password !== "string" ||
            username.length > 100 ||
            password.length > 200 ||
            username !== adminUsername ||
            !(await bcrypt.compare(password, adminPasswordHash))
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid username or password"
            });
        }

        req.session.regenerate(err => {
            if (err) {
                return res.status(500).json({
                    success: false,
                    message: "Session error"
                });
            }

            req.session.isAdmin = true;

            req.session.save(err => {
                if (err) {
                    return res.status(500).json({
                        success: false,
                        message: "Could not save session"
                    });
                }

                res.json({
                    success: true,
                    message: "Admin login successful"
                });
            });
        });

    } catch (error) {
        console.error("Admin login error:", error);

        res.status(500).json({
            success: false,
            message: "Login server error"
        });
    }
});

// ================= ADMIN LOGOUT =================

app.post("/api/admin/logout", requireAdmin, (req, res) => {
    req.session.destroy(err => {
        if (err) {
            return res.status(500).json({
                success: false,
                message: "Logout failed"
            });
        }

        res.clearCookie("shopx.sid", {
            httpOnly: true,
            secure: isProduction,
            sameSite: "lax"
        });

        res.json({
            success: true,
            message: "Admin logged out"
        });
    });
});

// ================= BACKEND TEST =================

app.get("/api", (req, res) => {
    res.json({
        message: "ShopX Backend is Running!"
    });
});

// ================= PRODUCTS API =================

app.get("/api/products", (req, res) => {
    const products = db.prepare(
        "SELECT * FROM products ORDER BY id DESC"
    ).all();

    res.json(products);
});

// ADD PRODUCT
app.post("/api/products", requireAdmin, (req, res) => {
    const { name, price, category, image, description } = req.body;

    if (
        !validText(name, 100) ||
        !validText(category, 60) ||
        !Number.isFinite(Number(price)) ||
        Number(price) <= 0 ||
        Number(price) > 10000000 ||
        (image !== undefined && typeof image !== "string") ||
        (description !== undefined && typeof description !== "string") ||
        String(image || "").length > 1000 ||
        String(description || "").length > 1000
    ) {
        return res.status(400).json({
            success: false,
            message: "Please enter valid product details"
        });
    }

    const result = db.prepare(`
        INSERT INTO products (name, price, category, image, description)
        VALUES (?, ?, ?, ?, ?)
    `).run(
        name.trim(),
        Number(price),
        category.trim(),
        image || "",
        description || ""
    );

    res.status(201).json({
        success: true,
        message: "Product added successfully",
        id: result.lastInsertRowid
    });
});

// EDIT PRODUCT
app.put("/api/products/:id", requireAdmin, (req, res) => {
    const id = validId(req.params.id);

    if (!id) {
        return res.status(400).json({
            success: false,
            message: "Invalid product ID"
        });
    }

    const { name, price, category, image, description } = req.body;

    if (
        !validText(name, 100) ||
        !validText(category, 60) ||
        !Number.isFinite(Number(price)) ||
        Number(price) <= 0 ||
        Number(price) > 10000000 ||
        (image !== undefined && typeof image !== "string") ||
        (description !== undefined && typeof description !== "string") ||
        String(image || "").length > 1000 ||
        String(description || "").length > 1000
    ) {
        return res.status(400).json({
            success: false,
            message: "Please enter valid product details"
        });
    }

    const result = db.prepare(`
        UPDATE products
        SET name = ?, price = ?, category = ?, image = ?, description = ?
        WHERE id = ?
    `).run(
        name.trim(),
        Number(price),
        category.trim(),
        image || "",
        description || "",
        id
    );

    if (result.changes === 0) {
        return res.status(404).json({
            success: false,
            message: "Product not found"
        });
    }

    res.json({
        success: true,
        message: "Product updated successfully"
    });
});

// DELETE PRODUCT
app.delete("/api/products/:id", requireAdmin, (req, res) => {
    const id = validId(req.params.id);

    if (!id) {
        return res.status(400).json({
            success: false,
            message: "Invalid product ID"
        });
    }

    const result = db.prepare(
        "DELETE FROM products WHERE id = ?"
    ).run(id);

    if (result.changes === 0) {
        return res.status(404).json({
            success: false,
            message: "Product not found"
        });
    }

    res.json({
        success: true,
        message: "Product deleted successfully"
    });
});

// ================= PRODUCT REVIEWS API =================

// GET REVIEWS
app.get("/api/reviews/:productId", (req, res) => {
    const productId = validId(req.params.productId);

    if (!productId) {
        return res.status(400).json({
            success: false,
            message: "Invalid product ID"
        });
    }

    const product = db.prepare(
        "SELECT id FROM products WHERE id = ?"
    ).get(productId);

    if (!product) {
        return res.status(404).json({
            success: false,
            message: "Product not found"
        });
    }

    const reviews = db.prepare(`
        SELECT id, product_id, rating, comment, created_at
        FROM reviews
        WHERE product_id = ?
        ORDER BY id DESC
        LIMIT 100
    `).all(productId);

    res.json(reviews);
});

// GET RATING SUMMARY
app.get("/api/reviews/:productId/rating", (req, res) => {
    const productId = validId(req.params.productId);

    if (!productId) {
        return res.status(400).json({
            success: false,
            message: "Invalid product ID"
        });
    }

    const product = db.prepare(
        "SELECT id FROM products WHERE id = ?"
    ).get(productId);

    if (!product) {
        return res.status(404).json({
            success: false,
            message: "Product not found"
        });
    }

    const rating = db.prepare(`
        SELECT
            COUNT(*) AS totalReviews,
            COALESCE(AVG(rating), 0) AS averageRating
        FROM reviews
        WHERE product_id = ?
    `).get(productId);

    res.json({
        productId,
        average: Number(rating.averageRating.toFixed(1)),
        count: rating.totalReviews,
        averageRating: Number(rating.averageRating.toFixed(1)),
        totalReviews: rating.totalReviews
    });
});

// SUBMIT REVIEW
app.post("/api/reviews", reviewLimiter, (req, res) => {
    const { productId, rating, comment } = req.body;

    const id = validId(productId);
    const score = Number(rating);

    if (
        !id ||
        !Number.isInteger(score) ||
        score < 1 ||
        score > 5 ||
        typeof comment !== "string" ||
        !comment.trim() ||
        comment.trim().length > 500
    ) {
        return res.status(400).json({
            success: false,
            message: "Please provide a valid rating and review"
        });
    }

    const product = db.prepare(
        "SELECT id FROM products WHERE id = ?"
    ).get(id);

    if (!product) {
        return res.status(404).json({
            success: false,
            message: "Product not found"
        });
    }

    const result = db.prepare(`
        INSERT INTO reviews (product_id, rating, comment)
        VALUES (?, ?, ?)
    `).run(id, score, comment.trim());

    res.status(201).json({
        success: true,
        message: "Review submitted successfully!",
        reviewId: result.lastInsertRowid
    });
});

// ================= CREATE ORDER =================

app.post("/api/orders", orderLimiter, (req, res) => {
    const { customer, items } = req.body;

    if (
        !customer ||
        typeof customer.name !== "string" ||
        typeof customer.phone !== "string" ||
        typeof customer.address !== "string" ||
        !validText(customer.name, 100) ||
        !/^[0-9]{10}$/.test(customer.phone) ||
        !validText(customer.address, 500) ||
        !Array.isArray(items) ||
        items.length === 0 ||
        items.length > 50
    ) {
        return res.status(400).json({
            message: "Please provide complete and valid order details"
        });
    }

    // Calculate price from database, never trust browser prices
    const getProduct = db.prepare(
        "SELECT id, name, price FROM products WHERE name = ?"
    );

    const verifiedItems = [];
    let total = 0;

    for (const item of items) {
        if (
            !item ||
            typeof item.name !== "string" ||
            !validText(item.name, 100)
        ) {
            return res.status(400).json({
                message: "Invalid order item"
            });
        }

        const product = getProduct.get(item.name.trim());

        if (!product) {
            return res.status(400).json({
                message: `Product not found: ${item.name}`
            });
        }

        verifiedItems.push({
            id: product.id,
            name: product.name,
            price: product.price
        });

        total += product.price;
    }

    total = Number(total.toFixed(2));

    const stmt = db.prepare(`
        INSERT INTO orders (customer, items, total, status)
        VALUES (?, ?, ?, ?)
    `);

    const result = stmt.run(
        JSON.stringify({
            name: customer.name.trim(),
            phone: customer.phone,
            address: customer.address.trim()
        }),
        JSON.stringify(verifiedItems),
        total,
        "Pending"
    );

    const order = {
        id: result.lastInsertRowid,
        customer,
        items: verifiedItems,
        total,
        status: "Pending"
    };

    console.log("Order saved in SQLite:", order.id);

    res.status(201).json({
        message: "Order saved successfully!",
        order
    });
});

// ================= ADMIN: VIEW ORDERS =================

app.get("/api/orders", requireAdmin, (req, res) => {
    const rows = db.prepare(
        "SELECT * FROM orders ORDER BY id DESC"
    ).all();

    const orders = rows.map(row => ({
        ...row,
        customer: JSON.parse(row.customer),
        items: JSON.parse(row.items)
    }));

    res.json(orders);
});

// ================= ADMIN: UPDATE ORDER =================

app.put("/api/orders/:id/status", requireAdmin, (req, res) => {
    const orderId = validId(req.params.id);
    const { status } = req.body;

    const allowedStatuses = [
        "Pending",
        "Shipped",
        "Delivered"
    ];

    if (!orderId || !allowedStatuses.includes(status)) {
        return res.status(400).json({
            message: "Invalid order ID or status"
        });
    }

    const result = db.prepare(
        "UPDATE orders SET status = ? WHERE id = ?"
    ).run(status, orderId);

    if (result.changes === 0) {
        return res.status(404).json({
            message: "Order not found"
        });
    }

    res.json({
        message: "Order status updated successfully!",
        id: orderId,
        status
    });
});

// ================= ADMIN: STATS =================

app.get("/api/stats", requireAdmin, (req, res) => {
    const stats = db.prepare(`
        SELECT
            COUNT(*) AS totalOrders,
            COALESCE(SUM(total), 0) AS totalSales,
            COUNT(DISTINCT json_extract(customer, '$.phone')) AS totalCustomers
        FROM orders
    `).get();

    const totalProducts = db.prepare(
        "SELECT COUNT(*) AS count FROM products"
    ).get().count;

    res.json({
        totalSales: stats.totalSales,
        totalOrders: stats.totalOrders,
        totalCustomers: stats.totalCustomers,
        totalProducts
    });
});

// ================= ADMIN: CUSTOMERS =================

app.get("/api/customers", requireAdmin, (req, res) => {
    const rows = db.prepare(
        "SELECT * FROM orders ORDER BY id DESC"
    ).all();

    const customers = rows.map(row => {
        const customer = JSON.parse(row.customer);

        return {
            orderId: row.id,
            name: customer.name,
            phone: customer.phone,
            address: customer.address,
            total: row.total,
            status: row.status
        };
    });

    res.json(customers);
});

// ================= FRONTEND =================

app.use(express.static(__dirname));

// ================= ERROR HANDLER =================

app.use((err, req, res, next) => {
    console.error("Server error:", err.message);

    if (res.headersSent) {
        return next(err);
    }

    res.status(500).json({
        success: false,
        message: "Internal server error"
    });
});

// ================= SERVER START =================

app.listen(PORT, () => {
    console.log(`ShopX server running at http://localhost:${PORT}`);
});