export async function getHardwareInfo(serialOrTag: string) {
  try {
    const response = await fetch("/api/hardware-info", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ serialOrTag }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Failed to fetch hardware info from server");
    }

    return data;
  } catch (error: any) {
    console.error("Error identifying hardware via server:", error);
    throw error;
  }
}
