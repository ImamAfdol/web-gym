const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

export const geminiJsonModel = {
  async generateContent(prompt) {
    const response = await fetch(`${API_URL}/api/gemini`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prompt }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || "Gagal menghubungi server AI backend");
    }

    const data = await response.json();
    return {
      response: {
        text: () => data.text,
      },
    };
  },
};
