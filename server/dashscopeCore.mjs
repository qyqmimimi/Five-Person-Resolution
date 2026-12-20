/**
 * Server-only DashScope call. Never import from browser code.
 */

const DASHSCOPE_URL =
  'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation';

const MAX_IMAGES = 2;
const MAX_PROMPT_CHARS = 8000;
const MAX_IMAGE_CHARS = 6_000_000;

export function validateGenerateBody(body) {
  if (!body || typeof body !== 'object') {
    throw Object.assign(new Error('invalid JSON body'), { statusCode: 400 });
  }
  const prompt = body.prompt;
  const images = body.images;
  if (typeof prompt !== 'string' || !prompt.trim()) {
    throw Object.assign(new Error('prompt is required'), { statusCode: 400 });
  }
  if (prompt.length > MAX_PROMPT_CHARS) {
    throw Object.assign(new Error('prompt too long'), { statusCode: 400 });
  }
  if (!Array.isArray(images) || images.length === 0) {
    throw Object.assign(new Error('images are required'), { statusCode: 400 });
  }
  if (images.length > MAX_IMAGES) {
    throw Object.assign(new Error('too many images'), { statusCode: 400 });
  }
  for (const image of images) {
    if (typeof image !== 'string' || image.length < 32 || image.length > MAX_IMAGE_CHARS) {
      throw Object.assign(new Error('invalid image payload'), { statusCode: 400 });
    }
    if (!image.startsWith('data:image/')) {
      throw Object.assign(new Error('images must be data URLs'), { statusCode: 400 });
    }
  }
  return { prompt: prompt.trim(), images };
}

export async function generateWithDashScope({ prompt, images }) {
  const apiKey = process.env.DASHSCOPE_API_KEY;
  if (!apiKey) {
    throw Object.assign(new Error('DASHSCOPE_API_KEY is not configured'), { statusCode: 503 });
  }

  const content = [
    ...images.map((image) => ({ image })),
    { text: prompt },
  ];

  const payload = {
    model: 'qwen-image-3.0',
    input: {
      messages: [
        {
          role: 'user',
          content,
        },
      ],
    },
    parameters: {
      n: 1,
      negative_prompt: 'low quality, text, watermark, blurry, deformed, distortion',
      size: '1024*1024',
      prompt_extend: false,
      prompt_extend_mode: 'direct',
      enable_thinking: false,
      watermark: false,
    },
  };

  const response = await fetch(DASHSCOPE_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(
      new Error(`DashScope API Error (${response.status}): ${data.message || data.code || response.statusText}`),
      { statusCode: 502 }
    );
  }
  if (data.code) {
    throw Object.assign(new Error(`Generation Failed: ${data.message}`), { statusCode: 502 });
  }

  const choices = data.output?.choices;
  if (choices?.length) {
    const messageContent = choices[0].message?.content || [];
    const imageItem = messageContent.find((item) => item.image);
    if (imageItem?.image) {
      return imageItem.image;
    }
  }

  throw Object.assign(new Error('No image found in response'), { statusCode: 502 });
}
