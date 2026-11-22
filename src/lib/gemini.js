import { GoogleGenerativeAI } from "@google/generative-ai";

const apiKey = import.meta.env.VITE_GEMINI_API_KEY;

const genAI = new GoogleGenerativeAI(apiKey || "");

export const geminiJsonModel = genAI.getGenerativeModel({
  model: "gemini-3.0-flash-preview", // Disamakan dengan Gemini 3 Flash Preview di n8n
  generationConfig: {
    responseMimeType: "application/json",
    temperature: 0.1,
    maxOutputTokens: 250,
  },
});
