const express = require("express");
const cors = require("cors");
const { GoogleGenerativeAI } = require("@google/generative-ai");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(
  cors({
    origin: process.env.FRONTEND_URL || "*",
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: true,
  }),
);
app.use(express.json());

// 1. Cek status server backend
app.get("/", (req, res) => {
  res.json({ status: "ok", message: "WebGym Backend API aktif di Railway" });
});

app.get("/api/health", (req, res) => {
  res.json({ status: "healthy", timestamp: new Date().toISOString() });
});

// 2. Endpoint Gemini JSON Model (Dipanggil dari src/lib/gemini.js)
app.post("/api/gemini", async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res
        .status(500)
        .json({ error: "GEMINI_API_KEY belum diatur di server" });
    }

    const { prompt } = req.body;
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: "gemini-3.0-flash-preview",
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.1,
        maxOutputTokens: 250,
      },
    });

    const result = await model.generateContent(prompt);
    const text = result.response.text();
    res.json({ text });
  } catch (error) {
    console.error("Error Gemini Backend:", error);
    res.status(500).json({ error: "Gagal memproses permintaan Gemini AI" });
  }
});

// 3. Endpoint AI Chatbot (Meneruskan pesan ke n8n Render)
app.post("/api/chat", async (req, res) => {
  try {
    const n8nUrl = process.env.N8N_WEBHOOK_URL;
    if (!n8nUrl) {
      return res
        .status(500)
        .json({ error: "N8N_WEBHOOK_URL belum diatur di server" });
    }

    const response = await fetch(n8nUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req.body),
    });

    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error("Error AI Chat:", error);
    res.status(500).json({ error: "Gagal memproses pesan ke AI backend" });
  }
});

// 4. Endpoint Pembayaran Midtrans Snap
app.post("/api/payment/token", async (req, res) => {
  try {
    const serverKey = process.env.MIDTRANS_SERVER_KEY;
    if (!serverKey) {
      return res
        .status(500)
        .json({ error: "MIDTRANS_SERVER_KEY belum diatur" });
    }

    const authString = Buffer.from(`${serverKey}:`).toString("base64");
    const response = await fetch(
      "https://app.sandbox.midtrans.com/snap/v1/transactions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Basic ${authString}`,
        },
        body: JSON.stringify(req.body),
      },
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json(data);
    }

    res.json(data);
  } catch (error) {
    console.error("Error Midtrans:", error);
    res.status(500).json({ error: "Gagal membuat token transaksi Midtrans" });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server WebGym Backend berjalan di port ${PORT}`);
});
