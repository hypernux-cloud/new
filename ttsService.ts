
import { GoogleGenAI, Modality } from "@google/genai";

function decodeBase64(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

export const generateSpeech = async (text: string, audioContext: AudioContext): Promise<AudioBuffer | null> => {
  try {
    // Create a new instance right before the call to ensure it uses the latest key
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || process.env.GEMINI_API_KEY });
    // Use gemini-2.5-flash-preview-tts model for text-to-speech tasks.
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text: `읽어줘: ${text}` }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' },
          },
        },
      },
    });

    // Extract base64 audio data from the response part.
    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) return null;

    const audioBytes = decodeBase64(base64Audio);
    return await decodeAudioData(audioBytes, audioContext, 24000, 1);
  } catch (error: any) {
    const errorStr = JSON.stringify(error);
    if (errorStr.includes('REFERRER_BLOCKED') || error?.message?.includes('referer')) {
      throw new Error('API 키 보안 설정(HTTP 리퍼러 제한)으로 인해 요청이 차단되었습니다.');
    }
    throw error;
  }
};
