import { apiFetch } from "./apiClient";

export async function getHardwareInfo(serialOrTag: string) {
  try {
    const response = await apiFetch("/api/hardware-info", {
      method: "POST",
      body: JSON.stringify({ serialOrTag }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || data.error || "Failed to fetch hardware info from server");
    }

    return data;
  } catch (error: any) {
    console.error("Error identifying hardware via server:", error);
    throw error;
  }
}
