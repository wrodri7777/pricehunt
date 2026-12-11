import express from "express";
import cors from "cors";
import crypto from "crypto";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "../frontend")));

/* ---- In-memory store ---- */
const db = {
  clicks: new Map(),
  commissions: [],
  alerts: [],
};


/* ---- Catalog ---- */
const CATALOG = [
  { 
    id: 1, 
    name: "Wireless Noise-Cancelling Headphones", 
    brand: "SonicWave", 
    category: "Electronics", 
    base: 245, 
    imageUrl: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=500&q=80",
    description: "Industry-leading noise cancellation with 30-hour battery life.",
    stores:[{n:"Amazon",r:0.03},{n:"Walmart",r:0.02},{n:"Target",r:0.05},{n:"Best Buy",r:0.01}]
  },
  { 
    id: 2, 
    name: "4K Action Camera Pro", 
    brand: "VistaCam", 
    category: "Electronics", 
    base: 330, 
    imageUrl: "https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=500&q=80",
    description: "Waterproof 4K action camera with advanced stabilization.",
    stores:[{n:"Amazon",r:0.03},{n:"Walmart",r:0.02},{n:"Best Buy",r:0.01}]
  },
  { 
    id: 3, 
    name: "Stainless Steel Coffee Maker", 
    brand: "BrewCraft", 
    category: "Home", 
    base: 82, 
    imageUrl: "https://images.unsplash.com/photo-1517668808822-9ebb02f2a0e6?w=500&q=80",
    description: "Programmable drip coffee maker with thermal carafe.",
    stores:[{n:"Target",r:0.05},{n:"Amazon",r:0.03},{n:"Walmart",r:0.02}]
  },
  { 
    id: 4, 
    name: "Ultralight Running Shoes", 
    brand: "TrailFire", 
    category: "Apparel", 
    base: 122, 
    imageUrl: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=500&q=80",
    description: "Breathable mesh running shoes with responsive cushioning.",
    stores:[{n:"Amazon",r:0.04},{n:"Target",r:0.05}]
  },
  { 
    id: 5, 
    name: "Smart Robot Vacuum", 
    brand: "CleanBot", 
    category: "Home", 
    base: 385, 
    imageUrl: "https://images.unsplash.com/photo-1518640467707-6811f4a6ab73?w=500&q=80",
    description: "Wi-Fi connected robotic vacuum with smart mapping technology.",
    stores:[{n:"Amazon",r:0.03},{n:"Walmart",r:0.02},{n:"Best Buy",r:0.01}]
  },
];

function jitter(seed, spread = 0.12) {
  const x = Math.sin(seed) * 10000;
  return (x - Math.floor(x)) * 2 * spread - spread;
}

function getStores(prod) {
  const bucket = Math.floor(Date.now() / 3600000);
  return prod.stores.map((s, i) => {
    const seed = prod.id * 100 + i * 13 + bucket;
    return { store: s.n, rate: s.r, price: +(prod.base * (1 + jitter(seed))).toFixed(2),
             shipping: i % 2 ? "Free" : "Free 2-day" };
  }).sort((a, b) => a.price - b.price);
}

function getHistory(prod) {
  const out = [];
  for (let d = 0; d < 7; d++)
    for (let h = 0; h < 4; h++) {
      const seed = prod.id * 37 + d * 7 + h;
      out.push({ price: +(prod.base * (1 + jitter(seed))).toFixed(2) });
    }
  return out;
}

/* ---- Routes ---- */
app.get("/api/products", (req, res) => {
  const q = (req.query.q || "").toLowerCase();
  const items = CATALOG
    .filter(p => !q || p.name.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q))
    .map(p => {
      const stores = getStores(p);
      return { id: p.id, name: p.name, brand: p.brand, category: p.category,
               stores, bestPrice: stores[0].price };
    });
  res.json({ items });
});

app.get("/api/history/:id", (req, res) => {
  const prod = CATALOG.find(p => p.id === Number(req.params.id));
  res.json({ productId: prod?.id, points: prod ? getHistory(prod) : [] });
});

app.get("/api/products", (req, res) => {
  const q = (req.query.q || "").toLowerCase();
  const items = CATALOG
    .filter(p => !q || p.name.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q))
    .map(p => {
      const stores = getStores(p);
      return { 
        id: p.id, 
        name: p.name, 
        brand: p.brand, 
        category: p.category,
        imageUrl: p.imageUrl,       // <-- ADD THIS
        description: p.description, // <-- ADD THIS
        stores, 
        bestPrice: stores[0].price 
      };
    });
  res.json({ items });
});

app.post("/api/alerts", (req, res) => {
  const { email, productId, targetPrice } = req.body;
  db.alerts.push({ id: crypto.randomUUID(), email, productId, targetPrice, createdAt: Date.now() });
  res.json({ ok: true });
});

app.get("/api/commissions", (req, res) => {
  const total = db.commissions.reduce((s, c) => s + c.commission, 0);
  const byStore = {};
  for (const c of db.commissions) byStore[c.store] = (byStore[c.store] || 0) + c.commission;
  const series = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() - (6 - i) * 86400000).toISOString().slice(0, 10);
    const rev = db.commissions.filter(c => new Date(c.ts).toISOString().slice(0, 10) === d)
      .reduce((s, c) => s + c.commission, 0);
    return { date: d, revenue: +rev.toFixed(2) };
  });
  res.json({ total: +total.toFixed(2), byStore, series, count: db.commissions.length });
});

// Manual postback for testing
app.get("/api/postback", (req, res) => {
  const { clickId, amount, store } = req.query;
  const click = db.clicks.get(clickId);
  if (!click) return res.status(404).json({ error: "Unknown clickId" });
  const commission = +(Number(amount) * 0.03).toFixed(2);
  db.commissions.push({ ...click, store: store || click.store, amount: Number(amount), commission, ts: Date.now() });
  res.json({ ok: true, commission });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, '0.0.0.0', () => console.log(`API running on port ${PORT}`));