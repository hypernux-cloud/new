
import { GoogleGenAI } from "@google/genai";

/**
 * Image Service using Gemini API (gemini-2.5-flash-image)
 * Generates high-quality images for YouTube Shorts.
 */

export const generateImage = async (prompt: string, referenceImage?: string, retries = 3): Promise<string | null> => {
  let attempt = 0;
  
  while (attempt <= retries) {
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || process.env.GEMINI_API_KEY });
      
      const parts: any[] = [];
      if (referenceImage) {
        const base64Data = referenceImage.split(',')[1] || referenceImage;
        parts.push({
          inlineData: {
            mimeType: "image/jpeg",
            data: base64Data
          }
        });
      }

      const enhancedPrompt = `${prompt}, Korean style, in Korea, Korean person, high quality, realistic`;
      parts.push({ text: enhancedPrompt });

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: { parts },
        config: {
          imageConfig: {
            aspectRatio: "9:16"
          }
        }
      });

      const candidate = response.candidates?.[0];
      if (!candidate || !candidate.content || !candidate.content.parts) {
        return null;
      }

      for (const part of candidate.content.parts) {
        if (part.inlineData) {
          return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
        }
      }

      return null;
    } catch (error: any) {
      attempt++;
      const errorStr = JSON.stringify(error);
      const isRateLimit = error?.message?.includes("429") || error?.status === 429 || errorStr.includes("429");
      const isReferrerBlocked = errorStr.includes('REFERRER_BLOCKED') || error?.message?.includes('referer');
      
      if (isReferrerBlocked) {
        throw new Error('API 키 보안 설정(HTTP 리퍼러 제한)으로 인해 요청이 차단되었습니다. Google Cloud 콘솔에서 API 키의 리퍼러 제한을 해제해 주세요.');
      }
      
      if (isRateLimit && attempt <= retries) {
        const delay = Math.pow(2, attempt) * 1000 + Math.random() * 1000;
        console.warn(`Rate limit hit. Retrying in ${Math.round(delay)}ms... (Attempt ${attempt}/${retries})`);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      
      console.error("Gemini image generation error detail:", error);
      throw error;
    }
  }
  throw new Error("Failed to generate image after retries");
};
