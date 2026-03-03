
import React, { useState, useRef, useEffect } from 'react';
import JSZip from 'jszip';
import { generateShortsScript, curateNews, generateShortsStrategy, getTrendingKeywords } from './geminiService';
import { generateSpeech } from './ttsService';
import { generateImage } from './imageService';
import { AppStatus, ShortsScriptResponse, WordPressConfig, CuratedNewsResponse, CuratedNewsItem, ShortsStrategyResponse } from './types';
import { audioBufferToMp3 } from './audioUtils';
import { postToWordPress } from './wordpressService';
import { createShortsVideo } from './videoUtils';
import { 
  AlertCircle, 
  Send, 
  Sparkles, 
  FileText, 
  Youtube, 
  RefreshCw, 
  ChevronRight,
  Monitor,
  Volume2,
  VolumeX,
  Play,
  Image as ImageIcon,
  Loader2,
  Download,
  Upload,
  Music,
  FileDown,
  Link as LinkIcon,
  Globe,
  Archive,
  CheckCircle2,
  Settings,
  Edit3,
  Zap,
  Landmark,
  TrendingUp,
  Trophy,
  Star,
  Cpu,
  Video,
  Clapperboard,
  X,
  Users,
  Palette,
  Search,
  Target,
  Calendar,
  ArrowRight,
  Flame,
  BarChart3,
  Clock
} from 'lucide-react';

declare global {
  interface Window {
    aistudio: {
      hasSelectedApiKey: () => Promise<boolean>;
      openSelectKey: () => Promise<void>;
    };
  }
}

const categories = [
  { id: 'breaking', name: '속보', icon: Zap, color: 'text-yellow-400' },
  { id: 'international', name: '국제', icon: Globe, color: 'text-cyan-400' },
  { id: 'politics', name: '정치', icon: Landmark, color: 'text-blue-400' },
  { id: 'economy', name: '경제', icon: TrendingUp, color: 'text-emerald-400' },
  { id: 'culture', name: '문화', icon: Palette, color: 'text-rose-400' },
  { id: 'society', name: '사회', icon: Users, color: 'text-indigo-400' },
  { id: 'tech', name: '과학/IT', icon: Cpu, color: 'text-purple-400' },
  { id: 'sports', name: '스포츠', icon: Trophy, color: 'text-orange-400' },
];

const App: React.FC = () => {
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [newsInput, setNewsInput] = useState('');
  const [referenceImage, setReferenceImage] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState(categories[0].name);
  const [status, setStatus] = useState<AppStatus>(AppStatus.IDLE);
  const [result, setResult] = useState<ShortsScriptResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [isAudioLoading, setIsAudioLoading] = useState(false);
  const [stepImages, setStepImages] = useState<{ [key: number]: string }>({});
  const [imageLoadingSteps, setImageLoadingSteps] = useState<{ [key: number]: boolean }>({});
  
  // Curator States
  const [curatorField, setCuratorField] = useState('IT');
  const [curatorKeyword, setCuratorKeyword] = useState('');
  const [curatorTarget, setCuratorTarget] = useState('2030 직장인');
  const [curatorDate, setCuratorDate] = useState(new Date().toISOString().split('T')[0]);
  const [curatedNews, setCuratedNews] = useState<CuratedNewsItem[] | null>(null);
  const [curationMetadata, setCurationMetadata] = useState<{ topTrends: string[], bestUploadTime: string, differentiationPoint: string } | null>(null);
  const [isCurating, setIsCurating] = useState(false);
  const [showCurator, setShowCurator] = useState(false);
  const [trendingKeywords, setTrendingKeywords] = useState<string[]>([]);
  const [isFetchingTrends, setIsFetchingTrends] = useState(false);

  // Strategy States
  const [strategy, setStrategy] = useState<ShortsStrategyResponse | null>(null);
  const [isGeneratingStrategy, setIsGeneratingStrategy] = useState(false);
  const [showStrategy, setShowStrategy] = useState(false);

  // Video Generation States
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [isVideoGenerating, setIsVideoGenerating] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);

  // WordPress Config
  const [wpConfig, setWpConfig] = useState<WordPressConfig>({
    url: '',
    username: '',
    appPassword: ''
  });
  const [wpStatus, setWpStatus] = useState<'IDLE' | 'POSTING' | 'SUCCESS' | 'ERROR'>('IDLE');
  const [showWpSettings, setShowWpSettings] = useState(false);
  const [hasApiKey, setHasApiKey] = useState(true);

  const audioContextRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const currentAudioBufferRef = useRef<AudioBuffer | null>(null);
  const fileInputRefs = useRef<{ [key: number]: HTMLInputElement | null }>({});
  const refImageInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const checkApiKey = async () => {
      if (window.aistudio) {
        const selected = await window.aistudio.hasSelectedApiKey();
        setHasApiKey(selected);
      }
    };
    checkApiKey();

    const saved = localStorage.getItem('wp_shorts_config');
    if (saved) {
      try { setWpConfig(JSON.parse(saved)); } catch (e) {}
    }
  }, []);

  const saveWpConfig = () => {
    localStorage.setItem('wp_shorts_config', JSON.stringify(wpConfig));
    setShowWpSettings(false);
  };

  const stopAudio = () => {
    if (audioSourceRef.current) {
      try {
        audioSourceRef.current.stop();
      } catch (e) {}
      audioSourceRef.current = null;
    }
    setIsAudioPlaying(false);
  };

  const playScriptAudio = async (scriptText: string, saveToBuffer = false) => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    }
    
    stopAudio();
    setIsAudioLoading(true);

    try {
      const buffer = await generateSpeech(scriptText, audioContextRef.current);
      if (buffer) {
        if (saveToBuffer) currentAudioBufferRef.current = buffer;
        
        const source = audioContextRef.current.createBufferSource();
        source.buffer = buffer;
        source.connect(audioContextRef.current.destination);
        source.onended = () => setIsAudioPlaying(false);
        
        audioSourceRef.current = source;
        source.start(0);
        setIsAudioPlaying(true);
      }
    } catch (err) {
      console.error("Audio generation error:", err);
    } finally {
      setIsAudioLoading(false);
    }
  };

  const generateSingleImage = async (index: number, prompt: string) => {
    setImageLoadingSteps(prev => ({ ...prev, [index]: true }));
    try {
      const imageUrl = await generateImage(prompt, referenceImage || undefined);
      if (imageUrl) {
        setStepImages(prev => ({ ...prev, [index]: imageUrl }));
      }
    } catch (err: any) {
      console.error(`Image generation failed for step ${index}:`, err);
      const errorStr = JSON.stringify(err);
      if (err.message?.includes('quota') || err.message?.includes('429') || errorStr.includes('429')) {
        setErrorMsg('이미지 생성 중 API 할당량이 초과되었습니다. 유료 결제가 완료된 API 키를 사용하시거나 잠시 후 다시 시도해 주세요.');
      } else {
        setErrorMsg(`이미지 생성 실패 (장면 ${index + 1}): ${err.message || '알 수 없는 오류'}`);
      }
    } finally {
      setImageLoadingSteps(prev => ({ ...prev, [index]: false }));
    }
  };

  const getYoutubeVideoId = (url: string) => {
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
    const match = url.match(regExp);
    return (match && match[2].length === 11) ? match[2] : null;
  };

  const handleGenerate = async () => {
    if (!newsInput.trim() && !youtubeUrl.trim()) {
      setErrorMsg('뉴스 기사나 유튜브 링크 중 하나는 입력해야 합니다.');
      setStatus(AppStatus.ERROR);
      return;
    }
    
    setStatus(AppStatus.LOADING);
    setWpStatus('IDLE');
    setVideoBlob(null);
    setStrategy(null);
    setErrorMsg('');
    setStepImages({});
    currentAudioBufferRef.current = null;
    stopAudio();
    
    try {
      const data = await generateShortsScript(newsInput, selectedCategory, youtubeUrl, referenceImage || undefined);
      setResult(data);
      setStatus(AppStatus.SUCCESS);
      
      const fullNarration = data.script.map(s => s.narration).join(' ');
      playScriptAudio(fullNarration, true);

      // Automatically generate strategy as well
      handleGenerateStrategy(newsInput || data.script.map(s => s.narration).join(' '), selectedCategory);

      // Sequential image generation with a small delay to avoid 429 Rate Limit errors
      for (let i = 0; i < data.script.length; i++) {
        await generateSingleImage(i, data.script[i].imagePrompt);
        // Add a 1-second delay between image requests to be safer with rate limits
        if (i < data.script.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }

    } catch (err: any) {
      console.error(err);
      const errorStr = JSON.stringify(err);
      if (err.message?.includes('quota') || err.message?.includes('429')) {
        setErrorMsg('API 할당량이 초과되었습니다. 상단의 [API 키 변경] 버튼을 눌러 다른 API 키(유료 프로젝트 추천)를 선택해 주세요.');
      } else if (errorStr.includes('REFERRER_BLOCKED') || err.message?.includes('referer')) {
        setErrorMsg('API 키 보안 설정(HTTP 리퍼러 제한)으로 인해 요청이 차단되었습니다. Google Cloud 콘솔에서 API 키의 리퍼러 제한을 해제하거나, 현재 도메인을 허용 목록에 추가해 주세요.');
      } else {
        setErrorMsg('대본 생성에 실패했습니다. 다시 시도해 주세요.');
      }
      setStatus(AppStatus.ERROR);
    }
  };

  const handleGenerateStrategy = async (input: string, cat: string) => {
    setIsGeneratingStrategy(true);
    try {
      const data = await generateShortsStrategy(input, cat);
      setStrategy(data);
    } catch (err) {
      console.error("Strategy generation failed:", err);
    } finally {
      setIsGeneratingStrategy(false);
    }
  };

  const handleProduceVideo = async () => {
    if (!currentAudioBufferRef.current || !result) {
      setErrorMsg('영상 제작을 위해 오디오와 모든 이미지가 준비되어야 합니다.');
      return;
    }

    // Check if all images are present
    const missingImages = result.script.some((_, i) => !stepImages[i]);
    if (missingImages) {
      setErrorMsg('모든 이미지가 생성될 때까지 잠시만 기다려주세요.');
      return;
    }

    setIsVideoGenerating(true);
    setVideoProgress(0);

    try {
      const blob = await createShortsVideo(result.script, stepImages, currentAudioBufferRef.current, (p) => {
        setVideoProgress(p);
      });
      setVideoBlob(blob);
    } catch (err) {
      console.error(err);
      setErrorMsg('영상 렌더링 중 오류가 발생했습니다.');
    } finally {
      setIsVideoGenerating(false);
    }
  };

  const downloadPackageZip = async () => {
    if (!result) return;
    const zip = new JSZip();
    
    const scriptText = `[바이럴 쇼츠 제작 패키지]\n\n` +
      `카테고리: ${selectedCategory}\n\n` +
      `[추천 제목]\n${result.titles.join('\n')}\n\n` +
      `[영상 설명 및 해시태그]\n${result.description}\n\n` +
      `[워드프레스 태그]\n${result.tags.join(', ')}\n\n` +
      `[대본 상세]\n` +
      result.script.map(s => `(${s.time})\n나레이션: ${s.narration}\n비주얼 방향: ${s.visual}`).join('\n\n');
    zip.file('script.txt', scriptText);
    
    if (currentAudioBufferRef.current) {
      const mp3Blob = audioBufferToMp3(currentAudioBufferRef.current);
      zip.file('narration.mp3', mp3Blob);
    }
    
    const imgFolder = zip.folder('images');
    for (const [idx, url] of Object.entries(stepImages)) {
      const res = await fetch(url as string);
      const blob = await res.blob();
      imgFolder?.file(`scene_${parseInt(idx) + 1}.png`, blob);
    }

    if (videoBlob) {
      zip.file('final_shorts_video.webm', videoBlob);
    }
    
    const content = await zip.generateAsync({ type: 'blob' });
    const zipUrl = URL.createObjectURL(content);
    const a = document.createElement('a');
    a.href = zipUrl;
    a.download = 'shorts_production_kit.zip';
    a.click();
    URL.revokeObjectURL(zipUrl);
  };

  const handleWordPressPost = async () => {
    if (!result || !wpConfig.url || !wpConfig.username || !wpConfig.appPassword) {
      setErrorMsg('워드프레스 설정을 먼저 완료해주세요.');
      setShowWpSettings(true);
      return;
    }

    setWpStatus('POSTING');
    try {
      const imageBlobs: { [key: number]: Blob } = {};
      for (const [idx, url] of Object.entries(stepImages)) {
        const res = await fetch(url as string);
        imageBlobs[parseInt(idx)] = await res.blob();
      }

      let audioBlob: Blob | undefined;
      if (currentAudioBufferRef.current) {
        audioBlob = audioBufferToMp3(currentAudioBufferRef.current);
      }

      await postToWordPress(wpConfig, result, imageBlobs, audioBlob, youtubeUrl, selectedCategory);
      setWpStatus('SUCCESS');
    } catch (err: any) {
      console.error(err);
      setWpStatus('ERROR');
      setErrorMsg(err.message || '워드프레스 포스팅 오류 발생');
    }
  };

  const handleReferenceImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setReferenceImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const updateScriptField = (idx: number, field: 'visual' | 'imagePrompt' | 'narration', value: string) => {
    if (!result) return;
    const newScript = [...result.script];
    newScript[idx] = { ...newScript[idx], [field]: value };
    setResult({ ...result, script: newScript });
  };

  const handleImageUpload = (idx: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setStepImages(prev => ({ ...prev, [idx]: reader.result as string }));
      };
      reader.readAsDataURL(file);
    }
  };

  const handleReset = () => {
    stopAudio();
    setNewsInput('');
    setYoutubeUrl('');
    setReferenceImage(null);
    setResult(null);
    setStepImages({});
    setVideoBlob(null);
    currentAudioBufferRef.current = null;
    setStatus(AppStatus.IDLE);
    setWpStatus('IDLE');
  };

  const handleOpenKeySelector = async () => {
    if (window.aistudio) {
      await window.aistudio.openSelectKey();
      setHasApiKey(true);
    }
  };

  const handleCurate = async () => {
    setIsCurating(true);
    setCuratedNews(null);
    setCurationMetadata(null);
    try {
      const data = await curateNews(curatorField, curatorTarget, curatorDate, curatorKeyword || undefined);
      if (data) {
        setCuratedNews(data.items);
        setCurationMetadata({
          topTrends: data.topTrends,
          bestUploadTime: data.bestUploadTime
        });
      } else {
        setErrorMsg('뉴스 큐레이션에 실패했습니다.');
      }
    } catch (err) {
      console.error(err);
      setErrorMsg('뉴스 큐레이션 중 오류가 발생했습니다.');
    } finally {
      setIsCurating(false);
    }
  };

  const handleTrendCurate = async () => {
    setIsFetchingTrends(true);
    setIsCurating(true);
    setCuratedNews(null);
    setCurationMetadata(null);
    try {
      const trends = await getTrendingKeywords();
      setTrendingKeywords(trends);
      if (trends.length > 0) {
        const trendString = trends.join(', ');
        const data = await curateNews(`구글 트렌드 급상승 키워드(${trendString})`, curatorTarget, curatorDate);
        if (data) {
          setCuratedNews(data.items);
          setCurationMetadata({
            topTrends: data.topTrends,
            bestUploadTime: data.bestUploadTime
          });
        }
      } else {
        setErrorMsg('트렌드 키워드를 가져오지 못했습니다.');
      }
    } catch (err) {
      console.error(err);
      setErrorMsg('트렌드 기반 큐레이션 중 오류가 발생했습니다.');
    } finally {
      setIsFetchingTrends(false);
      setIsCurating(false);
    }
  };

  const useCuratedNews = (item: CuratedNewsItem) => {
    setNewsInput(item.summary);
    // Try to match category
    const matchedCat = categories.find(c => item.category.includes(c.name) || item.originalTitle.includes(c.name));
    if (matchedCat) setSelectedCategory(matchedCat.name);
    setShowCurator(false);
    // Scroll to top
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen pb-20 px-4 md:px-8">
      <header className="max-w-6xl mx-auto py-8 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="bg-red-600 p-2 rounded-lg shadow-lg shadow-red-500/20">
            <Youtube className="w-6 h-6 text-white" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">Viral <span className="gradient-text">Shorts Pro</span></h1>
        </div>
        <div className="hidden md:flex items-center gap-4">
          <button 
            onClick={handleOpenKeySelector}
            className={`flex items-center gap-2 text-sm font-medium px-4 py-2 rounded-full transition-all ${hasApiKey ? 'text-slate-400 hover:text-white bg-slate-800' : 'text-white bg-red-600 hover:bg-red-500 animate-pulse'}`}
          >
            <Zap className="w-4 h-4" />
            {hasApiKey ? 'API 키 변경' : 'API 키 설정 필요'}
          </button>
          <button 
            onClick={() => setShowCurator(!showCurator)}
            className={`flex items-center gap-2 text-sm font-medium px-4 py-2 rounded-full transition-all ${showCurator ? 'bg-orange-500 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'}`}
          >
            <Search className="w-4 h-4" />
            SEO 뉴스 큐레이터
          </button>
          <button 
            onClick={() => setShowWpSettings(!showWpSettings)}
            className="flex items-center gap-2 text-sm font-medium text-slate-400 hover:text-white transition-colors bg-slate-800 px-4 py-2 rounded-full"
          >
            <Settings className="w-4 h-4" />
            워드프레스 설정
          </button>
          <span className="bg-orange-500/10 text-orange-400 px-3 py-1 rounded-full text-xs font-bold border border-orange-500/20">Master Editor Active</span>
        </div>
      </header>

      <main className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 mt-4">
        {showCurator && (
          <div className="lg:col-span-12 animate-in slide-in-from-top-4 duration-500 mb-8">
            <div className="glass-card rounded-[2.5rem] p-8 shadow-2xl border-orange-500/30 border-2 bg-gradient-to-br from-orange-900/10 to-transparent">
              <div className="flex flex-col md:flex-row items-center justify-between gap-6 mb-8">
                <div className="flex items-center gap-4">
                  <div className="bg-orange-500 p-3 rounded-2xl shadow-lg shadow-orange-500/20">
                    <Search className="w-6 h-6 text-white" />
                  </div>
                  <div>
                    <h2 className="text-2xl font-black text-white">SEO 뉴스 큐레이터</h2>
                    <p className="text-slate-400 text-sm">트렌드 분석을 통한 바이럴 뉴스 선별</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-4 w-full md:w-auto">
                  <div className="flex-1 md:flex-none">
                    <label className="text-[10px] font-black text-slate-500 uppercase mb-1 block ml-2">분야</label>
                    <div className="relative">
                      <Target className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                      <input type="text" className="bg-slate-900/50 border border-slate-700 rounded-xl py-2 pl-9 pr-4 text-sm text-white focus:ring-1 focus:ring-orange-500 w-full" value={curatorField} onChange={e => setCuratorField(e.target.value)} placeholder="IT, 경제..." />
                    </div>
                  </div>
                  <div className="flex-1 md:flex-none">
                    <label className="text-[10px] font-black text-slate-500 uppercase mb-1 block ml-2">검색 키워드 (직접 입력)</label>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                      <input type="text" className="bg-slate-900/50 border border-slate-700 rounded-xl py-2 pl-9 pr-4 text-sm text-white focus:ring-1 focus:ring-orange-500 w-full" value={curatorKeyword} onChange={e => setCuratorKeyword(e.target.value)} placeholder="예: 삼성전자, 손흥민..." />
                    </div>
                  </div>
                  <div className="flex-1 md:flex-none">
                    <label className="text-[10px] font-black text-slate-500 uppercase mb-1 block ml-2">타깃 독자</label>
                    <div className="relative">
                      <Users className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                      <input type="text" className="bg-slate-900/50 border border-slate-700 rounded-xl py-2 pl-9 pr-4 text-sm text-white focus:ring-1 focus:ring-orange-500 w-full" value={curatorTarget} onChange={e => setCuratorTarget(e.target.value)} placeholder="2030 직장인..." />
                    </div>
                  </div>
                  <div className="flex-1 md:flex-none">
                    <label className="text-[10px] font-black text-slate-500 uppercase mb-1 block ml-2">날짜</label>
                    <div className="relative">
                      <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                      <input type="date" className="bg-slate-900/50 border border-slate-700 rounded-xl py-2 pl-9 pr-4 text-sm text-white focus:ring-1 focus:ring-orange-500 w-full" value={curatorDate} onChange={e => setCuratorDate(e.target.value)} />
                    </div>
                  </div>
                  <button onClick={handleCurate} disabled={isCurating} className="bg-orange-500 hover:bg-orange-400 text-white px-8 py-2 rounded-xl font-bold text-sm transition-all shadow-lg shadow-orange-500/20 flex items-center gap-2 h-[38px] mt-5">
                    {isCurating && !isFetchingTrends ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    뉴스 선별하기
                  </button>
                  <button onClick={handleTrendCurate} disabled={isCurating} className="bg-slate-800 hover:bg-slate-700 text-white px-6 py-2 rounded-xl font-bold text-sm transition-all border border-orange-500/30 flex items-center gap-2 h-[38px] mt-5">
                    {isFetchingTrends ? <Loader2 className="w-4 h-4 animate-spin" /> : <TrendingUp className="w-4 h-4 text-orange-400" />}
                    실시간 트렌드 기반 선별
                  </button>
                </div>
              </div>

              {trendingKeywords.length > 0 && (
                <div className="mb-6 flex flex-wrap gap-2 animate-in fade-in slide-in-from-left-4">
                  <span className="text-[10px] font-black text-orange-500 uppercase tracking-widest flex items-center gap-1 mr-2">
                    <Flame className="w-3 h-3" /> 실시간 급상승:
                  </span>
                  {trendingKeywords.map((kw, idx) => (
                    <span key={idx} className="text-[10px] font-bold bg-orange-500/10 text-orange-400 border border-orange-500/20 px-2 py-1 rounded-lg">
                      {kw}
                    </span>
                  ))}
                </div>
              )}

              {curatedNews && (
                <div className="space-y-6 animate-in fade-in duration-500">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {curatedNews.map((item, idx) => (
                      <div key={idx} className="bg-slate-900/40 border border-slate-800 rounded-3xl p-5 hover:border-orange-500/50 transition-all group flex flex-col shadow-lg">
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-[8px] font-black text-orange-500 bg-orange-500/10 px-2 py-0.5 rounded-full uppercase tracking-widest">{item.category}</span>
                          <span className="text-[8px] font-bold text-slate-500">{item.source}</span>
                        </div>

                        <div className="mb-3">
                          <h4 className="font-bold text-slate-300 text-xs mb-2 line-clamp-2 min-h-[2rem]">{item.originalTitle}</h4>
                          <div className="bg-orange-500/5 border border-orange-500/20 p-2.5 rounded-xl">
                            <div className="text-[7px] font-black text-orange-500 uppercase mb-0.5">AI 제목</div>
                            <div className="text-white font-bold text-xs leading-tight line-clamp-2">{item.optimizedTitleA}</div>
                          </div>
                        </div>

                        <div className="bg-slate-950/50 p-2.5 rounded-xl border border-slate-800 mb-3">
                          <div className="text-[7px] font-black text-slate-500 uppercase mb-0.5">썸네일</div>
                          <div className="text-orange-400 font-black text-base tracking-tighter">{item.thumbnailCopy}</div>
                        </div>

                        <div className="text-[9px] text-slate-400 mb-4 flex-1 line-clamp-2">
                          {item.summary}
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-slate-800 mt-auto">
                          <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-slate-500 hover:text-white transition-colors">
                            <LinkIcon className="w-3.5 h-3.5" />
                          </a>
                          <button onClick={() => useCuratedNews(item)} className="bg-orange-500 hover:bg-orange-400 text-white px-3 py-1.5 rounded-lg font-bold text-[10px] transition-all flex items-center gap-1.5">
                            제작 <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {curationMetadata && (
                    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-6">
                      <div className="flex items-center gap-4">
                        <div className="flex items-center gap-2">
                          <TrendingUp className="w-3.5 h-3.5 text-orange-500" />
                          <span className="font-black text-white uppercase tracking-widest text-[8px]">트렌드:</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {curationMetadata.topTrends.slice(0, 3).map((trend, idx) => (
                            <span key={idx} className="text-[8px] text-slate-400 bg-slate-800 px-1.5 py-0.5 rounded-md">
                              {trend}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5 text-cyan-500" />
                        <span className="text-[8px] font-black text-slate-500 uppercase">최적 시간:</span>
                        <span className="text-xs font-black text-white">{curationMetadata.bestUploadTime}</span>
                      </div>
                    </div>
                  )}
                </div>
              )}
              
              {!curatedNews && !isCurating && (
                <div className="h-40 flex flex-col items-center justify-center text-slate-600 border-2 border-dashed border-slate-800 rounded-3xl">
                  <Flame className="w-8 h-8 mb-2 text-slate-800" />
                  <p className="text-sm font-bold">분야와 타깃을 입력하고 최신 트렌드 뉴스를 선별해보세요.</p>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="lg:col-span-4 flex flex-col gap-6">
          
          {showWpSettings && (
            <div className="glass-card rounded-3xl p-6 shadow-xl border-orange-500/50 border-2 animate-in slide-in-from-top-4">
              <h3 className="font-bold text-lg mb-4 flex items-center gap-2 text-orange-400">
                <Globe className="w-5 h-5" /> WordPress 연동
              </h3>
              <div className="space-y-3">
                <input type="text" placeholder="https://site.com" className="wp-input" value={wpConfig.url} onChange={e => setWpConfig({...wpConfig, url: e.target.value})} />
                <input type="text" placeholder="Username" className="wp-input" value={wpConfig.username} onChange={e => setWpConfig({...wpConfig, username: e.target.value})} />
                <input type="password" placeholder="App Password" className="wp-input" value={wpConfig.appPassword} onChange={e => setWpConfig({...wpConfig, appPassword: e.target.value})} />
                <button onClick={saveWpConfig} className="w-full bg-orange-500 text-white py-2 rounded-xl font-bold mt-2 hover:bg-orange-600 transition-colors">저장</button>
              </div>
            </div>
          )}

          <div className="glass-card rounded-3xl p-6 shadow-xl sticky top-8">
            <div className="mb-6">
              <div className="flex items-center gap-2 mb-3 text-red-500">
                <LinkIcon className="w-5 h-5" />
                <h2 className="font-bold text-lg text-slate-200">참고 유튜브 링크</h2>
              </div>
              <input type="text" className="w-full bg-slate-900/50 border border-slate-700 rounded-2xl py-4 px-4 text-slate-200 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-red-500/50 transition-all" placeholder="https://youtube.com/..." value={youtubeUrl} onChange={(e) => setYoutubeUrl(e.target.value)} />
              {getYoutubeVideoId(youtubeUrl) && (
                <div className="mt-4 aspect-video rounded-xl overflow-hidden border border-slate-700 shadow-lg animate-in fade-in slide-in-from-top-2">
                  <iframe
                    width="100%"
                    height="100%"
                    src={`https://www.youtube.com/embed/${getYoutubeVideoId(youtubeUrl)}`}
                    title="YouTube video player"
                    frameBorder="0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  ></iframe>
                </div>
              )}
            </div>

            {/* Reference Image Section */}
            <div className="mb-6">
              <div className="flex items-center gap-2 mb-3 text-emerald-400">
                <ImageIcon className="w-5 h-5" />
                <h2 className="font-bold text-lg text-slate-200">레퍼런스 이미지 (선택)</h2>
              </div>
              <div 
                className={`relative group h-32 w-full border-2 border-dashed rounded-2xl flex flex-col items-center justify-center transition-all cursor-pointer overflow-hidden ${referenceImage ? 'border-emerald-500/50 bg-emerald-500/5' : 'border-slate-800 hover:border-emerald-500/30 bg-slate-900/30'}`}
                onClick={() => !referenceImage && refImageInputRef.current?.click()}
              >
                {referenceImage ? (
                  <>
                    <img src={referenceImage} alt="Reference" className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <button 
                        onClick={(e) => { e.stopPropagation(); setReferenceImage(null); }}
                        className="p-2 bg-red-500 rounded-full text-white shadow-lg transform hover:scale-110 transition-transform"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <Upload className="w-6 h-6 text-slate-600 mb-2 group-hover:text-emerald-400 transition-colors" />
                    <span className="text-[10px] font-bold text-slate-500 uppercase">이미지 스타일 가이드 업로드</span>
                  </>
                )}
                <input 
                  type="file" 
                  accept="image/*" 
                  className="hidden" 
                  ref={refImageInputRef} 
                  onChange={handleReferenceImageUpload} 
                />
              </div>
            </div>

            <div className="mb-6">
              <div className="flex items-center gap-2 mb-3 text-cyan-400">
                <Sparkles className="w-5 h-5" />
                <h2 className="font-bold text-lg text-slate-200">카테고리</h2>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {categories.map((cat) => {
                  const Icon = cat.icon;
                  const isSelected = selectedCategory === cat.name;
                  return (
                    <button key={cat.id} onClick={() => setSelectedCategory(cat.name)} className={`flex flex-col items-center justify-center p-3 rounded-2xl border transition-all ${isSelected ? 'bg-slate-700/50 border-orange-500 ring-1 ring-orange-500' : 'bg-slate-900/50 border-slate-800 hover:border-slate-700 text-slate-500'}`}>
                      <Icon className={`w-5 h-5 mb-1 ${isSelected ? cat.color : 'text-slate-600'}`} />
                      <span className={`text-[10px] font-bold ${isSelected ? 'text-white' : ''}`}>{cat.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mb-6">
              <div className="flex items-center gap-2 mb-3 text-orange-400">
                <FileText className="w-5 h-5" />
                <h2 className="font-bold text-lg text-slate-200">뉴스 기사</h2>
              </div>
              <textarea className="w-full h-40 bg-slate-900/50 border border-slate-700 rounded-2xl p-4 text-slate-200 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-orange-500/50 transition-all resize-none" placeholder="기사 원문을 복사해 주세요..." value={newsInput} onChange={(e) => setNewsInput(e.target.value)} />
            </div>
            
            <button onClick={handleGenerate} disabled={status === AppStatus.LOADING || (!newsInput.trim() && !youtubeUrl.trim())} className={`w-full py-4 rounded-2xl font-bold flex items-center justify-center gap-2 transition-all transform active:scale-95 shadow-lg ${status === AppStatus.LOADING ? 'bg-slate-700 text-slate-400' : 'bg-gradient-to-r from-orange-500 to-rose-500 text-white hover:opacity-90'}`}>
              {status === AppStatus.LOADING ? <><Loader2 className="w-5 h-5 animate-spin" /> 콘텐츠 구성 중...</> : <><Sparkles className="w-5 h-5" /> 쇼츠 패키지 생성</>}
            </button>

            {status === AppStatus.SUCCESS && (
              <div className="mt-8 space-y-3 animate-in slide-in-from-bottom-2">
                <h3 className="font-black text-[10px] text-slate-500 uppercase tracking-widest border-b border-slate-800 pb-2">Integrated Export Hub</h3>
                
                <button 
                  onClick={handleProduceVideo}
                  disabled={isVideoGenerating}
                  className={`w-full flex flex-col items-center gap-1 p-4 rounded-xl transition-all border shadow-lg ${
                    isVideoGenerating ? 'bg-slate-800 border-slate-700' : 
                    videoBlob ? 'bg-purple-600 border-purple-500 text-white' : 
                    'bg-slate-900 border-slate-800 text-slate-300 hover:border-purple-500/50 group'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {isVideoGenerating ? <Loader2 className="w-5 h-5 animate-spin text-purple-400" /> : <Clapperboard className={`w-5 h-5 ${videoBlob ? 'text-white' : 'text-purple-400 group-hover:scale-110 transition-transform'}`} />}
                    <span className="font-bold text-sm">{isVideoGenerating ? '영상 렌더링 중...' : videoBlob ? '최종 영상 재생/다운로드' : '하나의 영상으로 합치기'}</span>
                  </div>
                  {isVideoGenerating && (
                    <div className="w-full h-1 bg-slate-700 rounded-full mt-2 overflow-hidden">
                      <div className="h-full bg-purple-500 transition-all duration-300" style={{ width: `${videoProgress}%` }}></div>
                    </div>
                  )}
                </button>

                <button onClick={downloadPackageZip} className="w-full flex items-center justify-center gap-3 bg-slate-800/50 hover:bg-slate-800 p-4 rounded-xl border border-slate-700 transition-all">
                  <Archive className="w-5 h-5 text-emerald-400" />
                  <span className="font-bold text-sm text-white">전체 압축 파일 다운로드</span>
                </button>

                <button onClick={handleWordPressPost} disabled={wpStatus === 'POSTING'} className={`w-full flex items-center justify-center gap-3 p-4 rounded-xl border text-sm font-bold ${wpStatus === 'POSTING' ? 'bg-slate-800 border-slate-700' : wpStatus === 'SUCCESS' ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400' : 'bg-blue-600/20 border-blue-600 text-blue-400 hover:bg-blue-600/30'}`}>
                  {wpStatus === 'POSTING' ? <Loader2 className="w-5 h-5 animate-spin" /> : wpStatus === 'SUCCESS' ? <CheckCircle2 className="w-5 h-5" /> : <Globe className="w-5 h-5" />}
                  {wpStatus === 'POSTING' ? '전송 중...' : wpStatus === 'SUCCESS' ? '포스팅 성공!' : '워드프레스 자동 발행'}
                </button>
              </div>
            )}
          </div>

          {status === AppStatus.ERROR && (
            <div className="bg-red-900/20 border border-red-500/50 p-6 rounded-2xl flex flex-col gap-4 text-red-400 animate-in shake">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <p className="text-sm font-medium">{errorMsg}</p>
              </div>
              {(errorMsg.includes('할당량') || errorMsg.includes('429')) && (
                <button 
                  onClick={handleOpenKeySelector}
                  className="bg-red-600 text-white px-4 py-2 rounded-xl text-xs font-bold hover:bg-red-500 transition-colors flex items-center justify-center gap-2"
                >
                  <Zap className="w-4 h-4" /> 유료 API 키로 변경하기
                </button>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-8">
          {status === AppStatus.IDLE && (
            <div className="h-full min-h-[500px] border-2 border-dashed border-slate-800 rounded-3xl flex flex-col items-center justify-center text-slate-600 p-8 text-center bg-slate-900/20">
              <Clapperboard className="w-16 h-16 mb-4 text-slate-800" />
              <p className="text-xl font-bold text-slate-500">뉴스를 입력하면 대본, 음성, 이미지를<br/>하나의 영상으로 완성해 드립니다.</p>
            </div>
          )}

          {status === AppStatus.SUCCESS && result && (
            <div className="space-y-6 animate-in fade-in duration-500 pb-20">
              
              {youtubeUrl && getYoutubeVideoId(youtubeUrl) && (
                <section className="glass-card rounded-3xl p-8 border-l-4 border-l-red-500 shadow-xl bg-gradient-to-br from-red-900/10 to-transparent">
                  <div className="flex items-center justify-between mb-6">
                    <h3 className="text-xl font-extrabold flex items-center gap-2">
                      <Youtube className="w-6 h-6 text-red-500" />
                      참고한 유튜브 영상
                    </h3>
                  </div>
                  <div className="aspect-video rounded-2xl overflow-hidden border border-slate-800 shadow-2xl bg-black">
                    <iframe
                      width="100%"
                      height="100%"
                      src={`https://www.youtube.com/embed/${getYoutubeVideoId(youtubeUrl)}`}
                      title="YouTube video player"
                      frameBorder="0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    ></iframe>
                  </div>
                </section>
              )}

              {videoBlob && (
                <section className="glass-card rounded-3xl p-8 border-2 border-purple-500/50 shadow-2xl bg-gradient-to-br from-purple-900/10 to-transparent">
                  <div className="flex items-center justify-between mb-6">
                    <h3 className="text-xl font-extrabold flex items-center gap-2">
                      <Video className="w-6 h-6 text-purple-400" />
                      완성된 바이럴 쇼츠 영상
                    </h3>
                    <button 
                      onClick={() => {
                        const url = URL.createObjectURL(videoBlob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = 'viral_shorts_video.webm';
                        a.click();
                      }}
                      className="bg-purple-600 hover:bg-purple-500 text-white px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition-all"
                    >
                      <Download className="w-4 h-4" /> 고화질 다운로드
                    </button>
                  </div>
                  <div className="flex justify-center bg-black/40 rounded-3xl p-4 border border-slate-800">
                    <video 
                      src={URL.createObjectURL(videoBlob)} 
                      controls 
                      className="h-[500px] rounded-2xl shadow-2xl border border-white/10"
                    />
                  </div>
                  <p className="mt-4 text-xs text-slate-500 text-center italic">※ 브라우저 렌더링 한계로 .webm 형식으로 저장됩니다. 유튜브 업로드 시 바로 사용 가능합니다.</p>
                </section>
              )}

              <section className="glass-card rounded-3xl p-8 border-l-4 border-l-rose-500 shadow-xl">
                <div className="flex items-center justify-between mb-6">
                  <h3 className="text-xl font-extrabold flex items-center gap-2">
                    <AlertCircle className="w-6 h-6 text-rose-500" />
                    추천 어그로 제목
                  </h3>
                  <button onClick={handleReset} className="text-slate-500 hover:text-white transition-colors"><RefreshCw className="w-5 h-5" /></button>
                </div>
                <div className="space-y-3">
                  {result.titles.map((title, idx) => (
                    <div key={idx} className="bg-slate-900/80 p-4 rounded-xl border border-slate-800 flex items-center gap-4 group">
                      <span className="text-2xl font-black text-slate-700">0{idx + 1}</span>
                      <input className="bg-transparent border-none text-rose-50 font-bold text-lg w-full focus:outline-none" value={title} onChange={(e) => {
                        const newTitles = [...result.titles];
                        newTitles[idx] = e.target.value;
                        setResult({...result, titles: newTitles});
                      }} />
                    </div>
                  ))}
                </div>
              </section>

              <section className="glass-card rounded-3xl p-8 border-l-4 border-l-emerald-500 shadow-xl">
                <div className="flex items-center gap-2 mb-6">
                  <FileText className="w-6 h-6 text-emerald-500" />
                  <h3 className="text-xl font-extrabold">쇼츠 영상 설명 (해시태그 포함)</h3>
                </div>
                <div className="bg-slate-900/80 p-6 rounded-xl border border-slate-800">
                  <textarea 
                    className="w-full bg-transparent border-none text-slate-200 text-sm focus:outline-none resize-none h-32" 
                    value={result.description} 
                    onChange={(e) => setResult({...result, description: e.target.value})}
                  />
                  <div className="mt-4 flex justify-end">
                    <button 
                      onClick={() => {
                        navigator.clipboard.writeText(result.description);
                        alert('설명이 복사되었습니다!');
                      }}
                      className="text-[10px] font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1 uppercase tracking-widest"
                    >
                      <Download className="w-3 h-3" /> 클립보드 복사
                    </button>
                  </div>
                </div>
              </section>

              <section className="glass-card rounded-3xl p-8 border-l-4 border-l-cyan-500 shadow-xl">
                <div className="flex items-center gap-2 mb-6">
                  <Sparkles className="w-6 h-6 text-cyan-500" />
                  <h3 className="text-xl font-extrabold">워드프레스 태그 (쉼표로 구분)</h3>
                </div>
                <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-800">
                  <input 
                    type="text"
                    className="w-full bg-transparent border-none text-slate-200 text-sm focus:outline-none" 
                    value={result.tags.join(', ')} 
                    onChange={(e) => {
                      const newTags = e.target.value.split(',').map(t => t.trim());
                      setResult({...result, tags: newTags});
                    }}
                    placeholder="태그1, 태그2, 태그3..."
                  />
                </div>
              </section>

              <section className="glass-card rounded-3xl p-8 shadow-xl relative">
                <div className="flex items-center justify-between mb-8 border-b border-slate-800 pb-4">
                  <div className="flex items-center gap-2">
                    <Edit3 className="w-5 h-5 text-orange-500" />
                    <h3 className="text-xl font-extrabold uppercase tracking-tight">Production Studio</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    {strategy && (
                      <button 
                        onClick={() => setShowStrategy(!showStrategy)}
                        className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold transition-all shadow-lg ${showStrategy ? 'bg-purple-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'}`}
                      >
                        <Monitor className="w-4 h-4" /> 쇼츠 전략 {showStrategy ? '숨기기' : '보기'}
                      </button>
                    )}
                    {result.script.some((_, i) => !stepImages[i]) && (
                      <button 
                        onClick={async () => {
                          for (let i = 0; i < result.script.length; i++) {
                            if (!stepImages[i]) {
                              await generateSingleImage(i, result.script[i].imagePrompt);
                              await new Promise(resolve => setTimeout(resolve, 1000));
                            }
                          }
                        }}
                        className="flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold bg-cyan-600 text-white hover:bg-cyan-500 transition-all shadow-lg"
                      >
                        <RefreshCw className="w-4 h-4" /> 실패한 이미지 재시도
                      </button>
                    )}
                    {isAudioLoading ? (
                      <span className="flex items-center gap-2 text-orange-500 font-bold text-sm animate-pulse"><Loader2 className="w-4 h-4 animate-spin" /> 음성 생성 중...</span>
                    ) : (
                      <button onClick={() => isAudioPlaying ? stopAudio() : playScriptAudio(result.script.map(s => s.narration).join(' '))} className={`flex items-center gap-2 px-6 py-2 rounded-full text-sm font-bold shadow-lg transition-all ${isAudioPlaying ? 'bg-rose-500 text-white' : 'bg-orange-500 text-white hover:opacity-90'}`}>
                        {isAudioPlaying ? <><VolumeX className="w-4 h-4" /> 중지</> : <><Volume2 className="w-4 h-4" /> 전체 미리듣기</>}
                      </button>
                    )}
                  </div>
                </div>

                {/* Shorts Strategy Section */}
                {showStrategy && strategy && (
                  <div className="mb-12 animate-in slide-in-from-bottom-4 duration-500">
                    <div className="bg-gradient-to-br from-purple-900/20 to-slate-900/40 border-2 border-purple-500/30 rounded-[2.5rem] p-8 shadow-2xl">
                      <div className="flex items-center gap-4 mb-8">
                        <div className="bg-purple-600 p-3 rounded-2xl shadow-lg shadow-purple-600/20">
                          <TrendingUp className="w-6 h-6 text-white" />
                        </div>
                        <div>
                          <h3 className="text-2xl font-black text-white uppercase tracking-tight">Shorts Algorithm Strategy</h3>
                          <p className="text-purple-400/70 text-sm font-medium">조회수 극대화를 위한 AI 전략 패키지</p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                        {/* Titles Section */}
                        <div className="space-y-6">
                          <div className="flex items-center gap-2 text-purple-400 mb-2">
                            <FileText className="w-5 h-5" />
                            <h4 className="font-bold uppercase tracking-widest text-xs">A/B/C Title Testing</h4>
                          </div>
                          <div className="space-y-3">
                            {[
                              { label: 'A안 (충격/호기심)', text: strategy.titles.a, color: 'border-red-500/30 bg-red-500/5' },
                              { label: 'B안 (검색 유입)', text: strategy.titles.b, color: 'border-blue-500/30 bg-blue-500/5' },
                              { label: 'C안 (감정 공감)', text: strategy.titles.c, color: 'border-emerald-500/30 bg-emerald-500/5' }
                            ].map((t, idx) => (
                              <div key={idx} className={`p-4 rounded-2xl border ${t.color} group hover:border-white/20 transition-all`}>
                                <div className="text-[10px] font-black text-slate-500 uppercase mb-1">{t.label}</div>
                                <div className="text-white font-bold">{t.text}</div>
                              </div>
                            ))}
                          </div>
                          <div className="bg-purple-600/10 border border-purple-500/30 p-4 rounded-2xl">
                            <div className="flex items-center gap-2 mb-2">
                              <CheckCircle2 className="w-4 h-4 text-purple-400" />
                              <span className="text-[10px] font-black text-purple-400 uppercase">AI 추천 전략</span>
                            </div>
                            <div className="text-white font-bold mb-1">{strategy.titles.recommendation}</div>
                            <div className="text-slate-400 text-xs italic">"{strategy.titles.reason}"</div>
                          </div>
                        </div>

                        {/* Thumbnails Section */}
                        <div className="space-y-6">
                          <div className="flex items-center gap-2 text-purple-400 mb-2">
                            <ImageIcon className="w-5 h-5" />
                            <h4 className="font-bold uppercase tracking-widest text-xs">Thumbnail Copy Sets</h4>
                          </div>
                          <div className="grid grid-cols-1 gap-4">
                            {[strategy.thumbnails.a, strategy.thumbnails.b, strategy.thumbnails.c].map((thumb, idx) => (
                              <div key={idx} className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 flex items-center gap-4 group hover:bg-slate-800 transition-all">
                                <div className="w-24 h-32 bg-slate-800 rounded-lg shrink-0 flex flex-col items-center justify-center p-2 border border-slate-700 relative overflow-hidden">
                                  <div className={`absolute inset-0 opacity-20 bg-purple-500`} />
                                  <div className="text-[8px] font-black text-white text-center leading-tight z-10">{thumb.mainText}</div>
                                  <div className="text-[6px] text-slate-400 text-center mt-1 z-10">{thumb.subText}</div>
                                </div>
                                <div className="flex-1">
                                  <div className="flex items-center gap-2 mb-2">
                                    <span className="text-[10px] font-black bg-purple-600/20 text-purple-400 px-2 py-0.5 rounded uppercase">{thumb.emotion}</span>
                                    <span className="text-[10px] font-bold text-slate-500">{thumb.color} 강조</span>
                                  </div>
                                  <div className="text-white font-bold text-sm mb-1">"{thumb.mainText}"</div>
                                  <div className="text-slate-400 text-xs">{thumb.subText}</div>
                                  <div className="text-slate-500 text-[10px] mt-2 italic">배경: {thumb.background}</div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="mt-8 pt-8 border-t border-purple-500/20 flex flex-wrap items-center justify-between gap-6">
                        <div className="flex items-center gap-4">
                          <div className="flex items-center gap-2">
                            <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Algorithm Optimized</span>
                          </div>
                          <div className="flex gap-2">
                            {strategy.hashtags.map((tag, idx) => (
                              <span key={idx} className="text-[10px] font-bold text-purple-400 bg-purple-400/10 px-2 py-1 rounded-lg">{tag}</span>
                            ))}
                          </div>
                        </div>
                        <div className="flex items-center gap-6">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                            <span className="text-[10px] font-bold text-slate-500 uppercase">모바일 가독성 검증</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                            <span className="text-[10px] font-bold text-slate-500 uppercase">첫 0.5초 시선 고정</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                
                <div className="space-y-16 relative before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-[1px] before:bg-slate-800">
                  {result.script.map((step, idx) => (
                    <div key={idx} className="relative pl-10 group">
                      <div className="absolute left-0 top-1.5 w-6 h-6 rounded-full bg-slate-950 border border-slate-700 z-10 flex items-center justify-center text-[10px] font-bold text-slate-500 group-hover:border-orange-500 group-hover:text-orange-500">
                        {idx + 1}
                      </div>
                      
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
                        <div className="space-y-6">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-orange-500 bg-orange-500/10 px-2 py-0.5 rounded uppercase tracking-wider">{step.time}</span>
                            <button onClick={() => playScriptAudio(step.narration)} className="p-2 rounded-full hover:bg-slate-800 text-slate-500 hover:text-orange-500 transition-colors"><Play className="w-4 h-4" /></button>
                          </div>
                          <div className="space-y-4">
                            <div>
                              <label className="text-[10px] font-black text-slate-600 uppercase mb-2 block">나레이션 대사</label>
                              <textarea className="w-full bg-slate-900/50 border border-slate-800 rounded-xl p-3 text-slate-200 text-sm focus:ring-1 focus:ring-orange-500 h-24" value={step.narration} onChange={(e) => updateScriptField(idx, 'narration', e.target.value)} />
                            </div>
                            <div>
                              <label className="text-[10px] font-black text-slate-600 uppercase mb-2 block">시각 효과 가이드</label>
                              <textarea className="w-full bg-slate-900/50 border border-slate-800 rounded-xl p-3 text-slate-400 text-xs focus:ring-1 focus:ring-blue-500 h-16" value={step.visual} onChange={(e) => updateScriptField(idx, 'visual', e.target.value)} />
                            </div>
                            <div>
                              <label className="text-[10px] font-black text-slate-600 uppercase mb-2 block">이미지 생성 프롬프트 (영어)</label>
                              <textarea className="w-full bg-slate-900/50 border border-slate-800 rounded-xl p-3 text-slate-400 text-[10px] font-mono focus:ring-1 focus:ring-emerald-500 h-20" value={step.imagePrompt} onChange={(e) => updateScriptField(idx, 'imagePrompt', e.target.value)} />
                            </div>
                          </div>
                        </div>
                        
                        <div className="flex flex-col gap-4">
                          <div className="relative aspect-[9/16] bg-slate-900 rounded-[2rem] overflow-hidden border border-slate-800 flex items-center justify-center group/img shadow-2xl">
                            {imageLoadingSteps[idx] ? (
                              <div className="flex flex-col items-center gap-2">
                                <Loader2 className="w-8 h-8 text-orange-500 animate-spin" />
                                <span className="text-[10px] uppercase font-bold text-slate-500">Generating...</span>
                              </div>
                            ) : stepImages[idx] ? (
                              <>
                                <img src={stepImages[idx]} alt={`Scene ${idx + 1}`} className="w-full h-full object-cover animate-in fade-in" />
                                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover/img:opacity-100 transition-opacity flex flex-col items-center justify-center gap-3">
                                  <button onClick={() => downloadImage(stepImages[idx], idx)} className="bg-white/10 p-4 rounded-full text-white border border-white/10 shadow-xl hover:scale-110 transition-transform mb-2"><Download className="w-6 h-6" /></button>
                                  <button onClick={() => generateSingleImage(idx, step.imagePrompt)} className="bg-cyan-500/80 px-4 py-2 rounded-full text-white text-[11px] font-bold border border-cyan-400/30 flex items-center gap-1.5">
                                    <RefreshCw className="w-3 h-3" /> AI 다시 생성
                                  </button>
                                  <button onClick={() => fileInputRefs.current[idx]?.click()} className="bg-orange-500/80 px-4 py-2 rounded-full text-white text-[11px] font-bold border border-orange-400/30">이미지 교체</button>
                                </div>
                              </>
                            ) : (
                              <div className="flex flex-col items-center gap-2 text-slate-800">
                                <ImageIcon className="w-8 h-8" />
                                <button onClick={() => generateSingleImage(idx, step.imagePrompt)} className="text-[10px] font-bold text-orange-500 hover:underline">이미지 생성</button>
                              </div>
                            )}
                          </div>
                          <input type="file" accept="image/*" className="hidden" ref={el => { fileInputRefs.current[idx] = el; }} onChange={(e) => handleImageUpload(idx, e)} />
                          <button onClick={() => fileInputRefs.current[idx]?.click()} className="flex items-center justify-center gap-2 py-3 bg-slate-800/30 hover:bg-slate-800 rounded-xl text-xs font-bold text-slate-400 hover:text-white border border-slate-800 transition-all">
                            <Upload className="w-3.5 h-3.5" /> 이미지 업로드
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      </main>

      <footer className="fixed bottom-0 left-0 right-0 h-16 pointer-events-none bg-gradient-to-t from-slate-950 to-transparent flex items-end justify-center pb-4 z-50">
        <p className="text-[10px] text-slate-700 font-bold tracking-widest uppercase bg-slate-950/80 px-6 py-2 rounded-full backdrop-blur-xl border border-slate-800">
          Viral Creator Studio • Advanced Video Rendering Enabled
        </p>
      </footer>
    </div>
  );
};

const downloadImage = (url: string, index: number) => {
  const a = document.createElement('a');
  a.href = url;
  a.download = `scene_${index + 1}.png`;
  a.click();
};

export default App;
