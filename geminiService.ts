
import { GoogleGenAI, Type } from "@google/genai";
import { ShortsScriptResponse, CuratedNewsResponse, ShortsStrategyResponse } from "./types";

export const generateShortsScript = async (
  newsText: string, 
  category: string, 
  youtubeUrl?: string,
  referenceImage?: string // Base64 string
): Promise<ShortsScriptResponse> => {
  // Create a new instance right before the call to ensure it uses the latest key
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || process.env.GEMINI_API_KEY });
  const model = 'gemini-3-flash-preview';
  
  const referenceUrlText = youtubeUrl ? `\n[참고 유튜브 영상 링크]: ${youtubeUrl}` : '';
  
  const systemInstruction = `
너는 구독자 100만 명을 보유한 뉴스 전문 유튜버이자, 시청자의 시선을 3초 안에 사로잡는 카피라이터야. 
현재 제작 중인 뉴스 카테고리는 [${category}]야.
제공된 뉴스 기사(및 참고 영상 링크, 레퍼런스 이미지)를 바탕으로 해당 카테고리에 최적화된 가장 자극적이고 재밌는 유튜브 쇼츠(Shorts) 대본을 작성해줘.
${referenceUrlText}

1. 제목: 클릭하지 않고는 못 배길 '어그로성' 제목 3개를 제안해줘. (숫자, 충격적 단어 포함)
2. 설명: 유튜브 쇼츠 업로드 시 사용할 영상 설명란 내용을 작성해줘. (핵심 요약, 관련 해시태그 5개 이상 포함)
3. 대본: 50~60초 분량의 나레이션 대본을 작성해줘. 해당 카테고리의 톤앤매너(예: 속보는 긴박함, 연예는 흥미 위주)를 살려줘.
4. 시각 요소: 각 문장별로 어울리는 이미지/영상 컨셉을 설명하고, 이미지 생성 AI를 위한 구체적인 영어 프롬프트(imagePrompt)도 작성해줘.
   * **중요**: 모든 이미지는 반드시 **한국(Korea)**을 배경으로 하며, 등장인물은 **한국인(Korean people)**, 풍경은 **한국의 장소(Korean landscapes/streets)**여야 해. 프롬프트에 'Korean', 'in Korea', 'Korean person' 등의 키워드를 명시적으로 포함해서 한국적인 분위기를 극대화해줘.
   * 레퍼런스 이미지가 제공된 경우, 해당 이미지의 스타일, 캐릭터, 분위기를 모든 이미지 프롬프트에 반영해서 일관성을 유지해줘.

[Script Structure]
- [0~5초] 후킹(Hooking): 시청자가 멈추게 할 충격적인 질문이나 사실 전달.
- [5~45초] 핵심 내용: 사건의 전개나 핵심 정보를 쉽고 빠르게 전달. (구어체 사용)
- [45~60초] 반전/의견: 참여 유도 및 마무리.

[Style]
- "~예요/거든요/대박이죠?" 같은 친근한 구어체 사용.
- 전문 용어는 초등학생도 이해할 수 있게 쉽게 풀어서 설명.
- 불필요한 서론(인사말 등)은 생략하고 바로 본론으로 시작.
`;

  const promptText = newsText || "영상의 제목과 대본을 구성해주세요.";
  const parts: any[] = [{ text: promptText }];

  if (referenceImage) {
    const base64Data = referenceImage.split(',')[1] || referenceImage;
    parts.push({
      inlineData: {
        mimeType: "image/jpeg",
        data: base64Data
      }
    });
  }

  const response = await ai.models.generateContent({
    model: model,
    contents: { parts },
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          titles: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "3 aggressive clickbait titles"
          },
          description: {
            type: Type.STRING,
            description: "YouTube Shorts video description with hashtags"
          },
          tags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "5-10 relevant keywords for WordPress tags (without #)"
          },
          script: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                time: { type: Type.STRING, description: "Timestamp e.g. 0-5s" },
                narration: { type: Type.STRING, description: "Colloquial narration text" },
                visual: { type: Type.STRING, description: "Visual description in Korean" },
                imagePrompt: { type: Type.STRING, description: "Detailed English prompt for image generation" }
              },
              required: ["time", "narration", "visual", "imagePrompt"]
            }
          }
        },
        required: ["titles", "description", "script"]
      }
    }
  });

  try {
    const text = response.text;
    if (!text) throw new Error("No response text");
    return JSON.parse(text) as ShortsScriptResponse;
  } catch (error) {
    console.error("Parsing error:", error);
    throw new Error("Failed to parse AI response");
  }
};

export const generateShortsStrategy = async (
  newsText: string,
  category: string
): Promise<ShortsStrategyResponse> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || process.env.GEMINI_API_KEY });
  const model = 'gemini-3-flash-preview';

  const systemInstruction = `
너는 유튜브 쇼츠 알고리즘과 모바일 시청자 심리를 깊이 이해하는 숏폼 콘텐츠 전문 기획자야.
뉴스 내용을 바탕으로 쇼츠에서 조회수를 극대화할 수 있는 제목과 썸네일 문구 패키지를 만들어줘.

[쇼츠 제목 규칙]
- 25자 이내
- 핵심 키워드를 앞에 배치
- 숫자, 이름, 결과값 포함 우선
- 궁금증 또는 충격을 첫 단어에서 유발

[썸네일 문구 규칙]
- 메인 텍스트: 5자 이내 (대형 강조)
- 서브 텍스트: 10자 이내 (보조 설명)
- 감정 방향: 충격 / 공감 / 분노 / 호기심 중 1개 선택

[쇼츠 알고리즘 원칙]
- 모바일 세로 화면 기준 사고
- 첫 0.5초 시선 고정이 핵심
- 10~60초 완주율을 높이는 제목/썸네일
- 감정 강도가 높을수록 공유율 상승
`;

  const response = await ai.models.generateContent({
    model: model,
    contents: `분야: ${category}\n뉴스 내용: ${newsText}`,
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          titles: {
            type: Type.OBJECT,
            properties: {
              a: { type: Type.STRING, description: "충격/호기심형" },
              b: { type: Type.STRING, description: "검색 유입형" },
              c: { type: Type.STRING, description: "감정 공감형" },
              recommendation: { type: Type.STRING, description: "추천 1개" },
              reason: { type: Type.STRING, description: "추천 이유 한 줄" }
            },
            required: ["a", "b", "c", "recommendation", "reason"]
          },
          thumbnails: {
            type: Type.OBJECT,
            properties: {
              a: {
                type: Type.OBJECT,
                properties: {
                  mainText: { type: Type.STRING },
                  subText: { type: Type.STRING },
                  emotion: { type: Type.STRING },
                  background: { type: Type.STRING },
                  color: { type: Type.STRING }
                },
                required: ["mainText", "subText", "emotion", "background", "color"]
              },
              b: {
                type: Type.OBJECT,
                properties: {
                  mainText: { type: Type.STRING },
                  subText: { type: Type.STRING },
                  emotion: { type: Type.STRING },
                  background: { type: Type.STRING },
                  color: { type: Type.STRING }
                },
                required: ["mainText", "subText", "emotion", "background", "color"]
              },
              c: {
                type: Type.OBJECT,
                properties: {
                  mainText: { type: Type.STRING },
                  subText: { type: Type.STRING },
                  emotion: { type: Type.STRING },
                  background: { type: Type.STRING },
                  color: { type: Type.STRING }
                },
                required: ["mainText", "subText", "emotion", "background", "color"]
              }
            },
            required: ["a", "b", "c"]
          },
          hashtags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "5 hashtags including #Shorts"
          }
        },
        required: ["titles", "thumbnails", "hashtags"]
      }
    }
  });

  try {
    const text = response.text;
    if (!text) throw new Error("No response text");
    return JSON.parse(text) as ShortsStrategyResponse;
  } catch (error) {
    console.error("Strategy Parsing error:", error);
    throw new Error("Failed to parse strategy response");
  }
};

export const curateNews = async (
  field: string,
  targetAudience: string,
  date: string,
  keyword?: string
): Promise<CuratedNewsResponse | null> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || process.env.GEMINI_API_KEY });
  const model = 'gemini-3-flash-preview';

  const keywordSection = keyword ? `검색 키워드: [${keyword}]` : '';

  const systemInstruction = `
당신은 대한민국 최고의 뉴스 큐레이터 겸 유튜브 콘텐츠 전략가입니다.
실시간 뉴스를 검색하고, 유튜브에서 즉시 조회수가 폭발할 수 있는 제목·썸네일 문구를 제공합니다.

${keywordSection}
[뉴스 검색 및 선별 원칙]
1. 실시간 우선순위: 최근 1~6시간 이내 속보/단독 우선.
2. 신뢰 언론사 우선: 주요 언론사 및 경제지.

오늘 날짜(${date})를 기준으로 [${field}] 분야에서 타깃 독자 [${targetAudience}]를 위한 뉴스 3개를 큐레이션해줘.
`;

  const response = await ai.models.generateContent({
    model: model,
    contents: `분야: ${field}, 타깃 독자: ${targetAudience}, 날짜: ${date}${keyword ? `, 키워드: ${keyword}` : ''}에 맞는 최신 뉴스 3개를 큐레이션해줘.`,
    config: {
      systemInstruction,
      tools: [{ googleSearch: {} }],
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                category: { type: Type.STRING },
                originalTitle: { type: Type.STRING },
                optimizedTitleA: { type: Type.STRING },
                thumbnailCopy: { type: Type.STRING },
                source: { type: Type.STRING },
                url: { type: Type.STRING },
                summary: { type: Type.STRING, description: "핵심 요약 1문장" }
              },
              required: ["category", "originalTitle", "optimizedTitleA", "thumbnailCopy", "source", "url", "summary"]
            }
          },
          topTrends: { type: Type.ARRAY, items: { type: Type.STRING } },
          bestUploadTime: { type: Type.STRING }
        },
        required: ["items", "topTrends", "bestUploadTime"]
      }
    }
  });

  try {
    const text = response.text;
    if (!text) throw new Error("No response text");
    return JSON.parse(text) as CuratedNewsResponse;
  } catch (error) {
    console.error("Curator Parsing error:", error);
    return null;
  }
};

export const getTrendingKeywords = async (): Promise<string[]> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || process.env.GEMINI_API_KEY });
  const model = 'gemini-3-flash-preview';

  const response = await ai.models.generateContent({
    model: model,
    contents: "지금 현재 한국과 전세계에서 가장 핫한 구글 트렌드 급상승 키워드 TOP 10을 리스트업해줘.",
    config: {
      tools: [{ googleSearch: {} }],
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          keywords: {
            type: Type.ARRAY,
            items: { type: Type.STRING }
          }
        },
        required: ["keywords"]
      }
    }
  });

  try {
    const text = response.text;
    if (!text) return [];
    const data = JSON.parse(text);
    return data.keywords || [];
  } catch (error) {
    console.error("Trending keywords error:", error);
    return [];
  }
};
