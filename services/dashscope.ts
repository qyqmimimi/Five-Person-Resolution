/**
 * Browser client for image synthesis.
 * The DashScope API key stays on the server; this only calls /api/generate.
 */

export async function generateImageWithDashScope(
  prompt: string,
  images: string[]
): Promise<string> {
  const response = await fetch('/api/generate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ prompt, images }),
  });

  const data = await response.json().catch(() => ({} as { error?: string; imageUrl?: string }));

  if (!response.ok) {
    throw new Error(data.error || `Synthesis request failed (${response.status})`);
  }

  if (!data.imageUrl) {
    throw new Error('No image found in response');
  }

  return data.imageUrl;
}
