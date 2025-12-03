import React, { useEffect, useRef, useState, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality, Type } from '@google/genai';
import { SYSTEM_INSTRUCTION, SUBMIT_ASSESSMENT_TOOL } from '../constants';
import { AssessmentReport, HamdItemResult } from '../types';
import { floatTo16BitPCM, base64ToUint8Array, arrayBufferToBase64 } from '../utils/audioUtils';
import Waveform from './Waveform';

interface LiveSessionProps {
  onComplete: (report: AssessmentReport) => void;
  onExit: () => void;
}

// Noise gate threshold
const NOISE_THRESHOLD = 0.02;

const LiveSession: React.FC<LiveSessionProps> = ({ onComplete, onExit }) => {
  const [status, setStatus] = useState<'connecting' | 'connected' | 'error' | 'processing'>('connecting');
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  const [hasAiSpoken, setHasAiSpoken] = useState(false); // Track if AI has started the conversation
  const [retryCount, setRetryCount] = useState(0);
  
  // Refs for cleanup and access
  const statusRef = useRef(status);
  const activeSessionRef = useRef<any>(null);
  const isReadyRef = useRef(false);
  const retryCountRef = useRef(0);
  const transcriptRef = useRef<string>(""); // Store conversation history
  const hasAiSpokenRef = useRef(false); // Ref to track AI spoken state within callbacks
  
  // Audio Refs
  const inputContextRef = useRef<AudioContext | null>(null);
  const outputContextRef = useRef<AudioContext | null>(null);
  const inputAnalyzerRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  
  // Playback Refs
  const nextStartTimeRef = useRef<number>(0);
  const audioSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const outputGainRef = useRef<GainNode | null>(null);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const cleanupAudio = useCallback(() => {
     isReadyRef.current = false;
     
     // Stop all playing sources
     audioSourcesRef.current.forEach(source => {
         try { source.stop(); } catch(e) {}
     });
     audioSourcesRef.current.clear();
     
     if (processorRef.current) {
        try {
            processorRef.current.disconnect();
            processorRef.current.onaudioprocess = null;
        } catch (e) {
            // Ignore disconnect errors
        }
     }
     if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
     }
     if (inputContextRef.current && inputContextRef.current.state !== 'closed') {
        inputContextRef.current.close();
     }
     if (outputContextRef.current && outputContextRef.current.state !== 'closed') {
        outputContextRef.current.close();
     }
     
     activeSessionRef.current = null;
  }, []);

  // Helper to generate report from transcript if Live API fails
  const generateReportFromTranscript = async () => {
    console.log("Generating report from transcript fallback...");
    const apiKey = process.env.API_KEY;
    const currentTranscript = transcriptRef.current;

    console.log("Transcript length:", currentTranscript?.length);
    
    if (!apiKey || !currentTranscript || currentTranscript.length < 10) {
        console.warn("No transcript available for fallback report.");
        return null;
    }

    try {
        const ai = new GoogleGenAI({ apiKey });
        
        // Define schema for standard generateContent
        const responseSchema = {
            type: Type.OBJECT,
            properties: {
                items: {
                    type: Type.ARRAY,
                    items: {
                        type: Type.OBJECT,
                        properties: {
                            id: { type: Type.NUMBER },
                            score: { type: Type.NUMBER },
                            reason: { type: Type.STRING }
                        }
                    }
                },
                summary: { type: Type.STRING },
                totalScore: { type: Type.NUMBER },
                severity: { type: Type.STRING }
            }
        };

        const prompt = `
        You are an expert psychiatrist. Based on the following transcript of a HAMD-24 assessment, generate a final JSON report.
        
        Transcript:
        ${currentTranscript}

        Instructions:
        1. Score ALL 24 items of the HAMD scale.
        2. If an item was discussed, score it (0-4).
        3. If an item was NOT discussed, score it 0 and set reason to "未评估 (Not assessed)".
        4. Provide a summary in Chinese.
        5. Calculate total score.
        6. Determine severity (Normal, Mild, Moderate, Severe).
        `;

        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                responseSchema: responseSchema
            }
        });

        const text = response.text;
        if (text) {
            return JSON.parse(text);
        }
    } catch (e) {
        console.error("Fallback generation failed:", e);
    }
    return null;
  };

  const connectSession = useCallback(async () => {
    try {
        cleanupAudio();
        setStatus('connecting');
        setHasAiSpoken(false); 
        hasAiSpokenRef.current = false; // Reset ref logic

        const apiKey = process.env.API_KEY;
        if (!apiKey) {
          throw new Error("API Key not found");
        }

        const ai = new GoogleGenAI({ apiKey });
        
        // 1. Setup Audio Input
        const stream = await navigator.mediaDevices.getUserMedia({ audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
        }});
        streamRef.current = stream;

        // Try to use 16kHz, but fall back to default if needed (will resample via context)
        const inputContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
        inputContextRef.current = inputContext;
        const inputSampleRate = inputContext.sampleRate;

        const inputSource = inputContext.createMediaStreamSource(stream);
        const analyzer = inputContext.createAnalyser();
        analyzer.fftSize = 256;
        inputAnalyzerRef.current = analyzer;
        
        const processor = inputContext.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        inputSource.connect(analyzer);
        analyzer.connect(processor);
        processor.connect(inputContext.destination);

        // 2. Setup Audio Output
        outputContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
        outputGainRef.current = outputContextRef.current.createGain();
        outputGainRef.current.connect(outputContextRef.current.destination);

        // 3. Connect to Gemini Live
        const sessionPromise = ai.live.connect({
          model: 'gemini-2.5-flash-native-audio-preview-09-2025',
          config: {
            responseModalities: [Modality.AUDIO],
            systemInstruction: SYSTEM_INSTRUCTION,
            tools: [{ functionDeclarations: [SUBMIT_ASSESSMENT_TOOL] }],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
            },
            // Correct config: Pass empty objects to enable transcription
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
          callbacks: {
            onopen: () => {
              console.log("Session connected");
              setStatus('connected');
              // NOTE: Do NOT reset transcriptRef here to preserve history on retries
              
              // Resolve session reference
              sessionPromise.then(session => {
                  activeSessionRef.current = session;
                  isReadyRef.current = true;
                  
                  // Send trigger immediately to remove delay
                  if (activeSessionRef.current && typeof activeSessionRef.current.send === 'function') {
                       try {
                           activeSessionRef.current.send({ 
                               parts: [{ text: "Start now." }], 
                               turnComplete: true 
                           });
                       } catch (e) {
                           console.warn("Failed to send initial trigger:", e);
                       }
                  }
              });
            },
            onmessage: async (message: LiveServerMessage) => {
              const serverContent = message.serverContent as any;

              // Check if AI has started interacting (audio or text)
              // Use ref to avoid re-rendering or dependency loop
              if (!hasAiSpokenRef.current) {
                  if (serverContent?.modelTurn || serverContent?.outputTranscription?.text) {
                      hasAiSpokenRef.current = true;
                      setHasAiSpoken(true);
                  }
              }

              // Capture Transcription for Fallback
              // Output (AI) Transcription
              if (serverContent?.outputTranscription?.text) {
                  const text = serverContent.outputTranscription.text;
                  console.log("AI Transcribed:", text);
                  transcriptRef.current += `AI: ${text}\n`;
              }
              // Input (User) Transcription
              if (serverContent?.inputTranscription?.text) {
                  const text = serverContent.inputTranscription.text;
                  console.log("User Transcribed:", text);
                  transcriptRef.current += `User: ${text}\n`;
              }

              // Handle Audio Output
              const audioData = message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
              if (audioData && outputContextRef.current && outputGainRef.current) {
                const ctx = outputContextRef.current;
                const pcmData = base64ToUint8Array(audioData);
                
                const audioBuffer = ctx.createBuffer(1, pcmData.length / 2, 24000);
                const channelData = audioBuffer.getChannelData(0);
                const view = new DataView(pcmData.buffer);
                for (let i = 0; i < channelData.length; i++) {
                    channelData[i] = view.getInt16(i * 2, true) / 32768.0;
                }

                const source = ctx.createBufferSource();
                source.buffer = audioBuffer;
                source.connect(outputGainRef.current);
                
                const now = ctx.currentTime;
                if (nextStartTimeRef.current < now) {
                    nextStartTimeRef.current = now;
                }
                source.start(nextStartTimeRef.current);
                nextStartTimeRef.current += audioBuffer.duration;
                
                audioSourcesRef.current.add(source);
                setIsAiSpeaking(true);

                source.onended = () => {
                    audioSourcesRef.current.delete(source);
                    if (audioSourcesRef.current.size === 0) {
                        setIsAiSpeaking(false);
                    }
                };
              }

              // Handle Interruption
              if (message.serverContent?.interrupted) {
                 audioSourcesRef.current.forEach(src => {
                     try { src.stop(); } catch (e) {}
                 });
                 audioSourcesRef.current.clear();
                 nextStartTimeRef.current = 0;
                 setIsAiSpeaking(false);
              }

              // Handle Function Call
              const toolCall = message.toolCall;
              if (toolCall) {
                for (const fc of toolCall.functionCalls) {
                  if (fc.name === 'submit_assessment') {
                    // Stop everything
                    cleanupAudio();
                    setStatus('processing');
                    
                    const rawArgs = fc.args as any;
                    
                    // Parse received items
                    let receivedItems: HamdItemResult[] = [];
                    if (rawArgs && Array.isArray(rawArgs.items)) {
                        receivedItems = rawArgs.items.map((item: any, index: number) => ({
                            id: (item.id && typeof item.id === 'number') ? item.id : (index + 1),
                            score: (typeof item.score === 'number') ? item.score : 0,
                            reason: item.reason || "未提供详细理由"
                        }));
                    }
                    
                    // MERGE with full 24 items list to ensure no missing items in report
                    const fullItems = Array.from({ length: 24 }, (_, i) => i + 1).map(id => {
                        const existing = receivedItems.find(it => it.id === id);
                        if (existing) return existing;
                        return { 
                            id, 
                            score: 0, 
                            reason: "未评估 (因会话提前结束或未提及)" 
                        };
                    });
                    
                    // Recalculate total score
                    let calculatedTotal = fullItems.reduce((sum, item) => sum + item.score, 0);
                    
                    // Fallback for total score
                    if (calculatedTotal === 0 && rawArgs && typeof rawArgs.totalScore === 'number' && rawArgs.totalScore > 0) {
                        calculatedTotal = rawArgs.totalScore;
                    }

                    const report: AssessmentReport = {
                        items: fullItems,
                        summary: (rawArgs && rawArgs.summary) || "评估已完成。",
                        totalScore: calculatedTotal,
                        severity: (rawArgs && rawArgs.severity) || ""
                    };
                    
                    if (!report.severity) {
                         const score = report.totalScore;
                         if (score < 8) report.severity = "正常 (Normal)";
                         else if (score < 20) report.severity = "轻度抑郁 (Mild)";
                         else if (score < 35) report.severity = "中/重度抑郁 (Moderate/Severe)";
                         else report.severity = "极重度抑郁 (Very Severe)";
                    }
                    
                    onComplete(report);
                    
                    if (activeSessionRef.current) {
                        try {
                            activeSessionRef.current.sendToolResponse({
                                functionResponses: [{
                                    id: fc.id,
                                    name: fc.name,
                                    response: { result: "Report generated successfully." }
                                }]
                            });
                        } catch(e) { console.warn("Tool response send failed", e); }
                    }
                    return;
                  }
                }
              }
            },
            onerror: (err) => {
              console.error("Gemini Live Error:", err);
              // Retry Logic for Internal Errors or Connection failures
              if (statusRef.current !== 'processing') {
                  if (retryCountRef.current < 3) {
                      console.log(`Retrying connection (${retryCountRef.current + 1}/3)...`);
                      retryCountRef.current += 1;
                      setRetryCount(c => c + 1);
                      // Cleanup and retry after 1s
                      cleanupAudio();
                      setTimeout(() => connectSession(), 1000);
                  } else {
                      setStatus('error');
                  }
              }
            },
            onclose: () => {
              console.log("Gemini Live Closed");
              if (statusRef.current !== 'processing') {
                 setStatus('error');
                 activeSessionRef.current = null;
              }
            }
          }
        });

        // Audio Processing Loop
        processor.onaudioprocess = (e) => {
            // Check if ready to stream
            // Prevent sending audio if AI hasn't spoken yet (stops background noise from interrupting initiation)
            if (!isReadyRef.current || statusRef.current !== 'connected' || audioSourcesRef.current.size > 0 || !hasAiSpokenRef.current) {
                return;
            }

            const inputData = e.inputBuffer.getChannelData(0);
            
            // Noise Gate
            let sumSquares = 0;
            for (let i = 0; i < inputData.length; i++) {
                sumSquares += inputData[i] * inputData[i];
            }
            const rms = Math.sqrt(sumSquares / inputData.length);

            if (rms < NOISE_THRESHOLD) {
                inputData.fill(0);
            }

            const pcm16 = floatTo16BitPCM(inputData);
            const base64Data = arrayBufferToBase64(pcm16.buffer);
            
            // Send audio if session is available
            if (activeSessionRef.current) {
                try {
                    activeSessionRef.current.sendRealtimeInput({
                        media: {
                            mimeType: `audio/pcm;rate=${inputSampleRate}`,
                            data: base64Data
                        }
                    });
                } catch (err) {
                    console.warn("Audio stream send error:", err);
                }
            }
        };

    } catch (e) {
        console.error("Initialization error:", e);
        if (retryCountRef.current < 3) {
             retryCountRef.current += 1;
             setRetryCount(c => c + 1);
             setTimeout(() => connectSession(), 1000);
        } else {
             setStatus('error');
        }
    }
  }, [cleanupAudio, onComplete]); // Removed hasAiSpoken dependency to avoid reconnect loop

  useEffect(() => {
    connectSession();
    return () => {
        cleanupAudio();
    };
  }, [connectSession, cleanupAudio]);

  const handleGracefulExit = async () => {
     if (statusRef.current === 'processing') return;
     setStatus('processing');
     
     // Stop audio input immediately
     if (processorRef.current) {
         try {
            processorRef.current.disconnect();
            processorRef.current.onaudioprocess = null;
         } catch (e) {
             // ignore
         }
     }

     let reportGenerated = false;

     const handleFallback = async () => {
         if (reportGenerated) return;
         reportGenerated = true;
         
         console.warn("Generating fallback report from transcript...");
         const fallbackReport = await generateReportFromTranscript();
         
         if (fallbackReport) {
             onComplete(fallbackReport);
         } else {
             // Ultimate fallback if even offline generation fails
             onComplete({
                totalScore: 0,
                severity: "评估未完成 (Incomplete)",
                summary: "由于网络连接超时且无法恢复对话记录，报告自动生成失败。请检查麦克风权限或网络设置后重试。",
                items: Array.from({ length: 24 }, (_, i) => ({
                    id: i + 1,
                    score: 0,
                    reason: "数据获取失败"
                }))
             });
         }
     };

     // Timer to force fallback if Live model hangs
     const forceReportTimeout = setTimeout(handleFallback, 10000);

     // Try to send Live command
     // Check if session exists and send is a function before attempting
     if (activeSessionRef.current && typeof activeSessionRef.current.send === 'function') {
         try {
             activeSessionRef.current.send({
                 parts: [{ text: "SYSTEM_URGENT: USER PRESSED 'GENERATE REPORT'. STOP SPEAKING IMMEDIATELY. CALL `submit_assessment` TOOL NOW. Do not ask for confirmation. Estimate scores for discussed items based on context. Default others to 0. Generate the report NOW." }],
                 turnComplete: true 
             });
             // If successful, we wait for the tool call in onmessage to clear the timeout and call onComplete
             return; 
         } catch (e) {
             console.warn("Error sending exit command to active session, switching to fallback:", e);
             clearTimeout(forceReportTimeout);
             await handleFallback();
         }
     } else {
         console.warn("Session not active or send method unavailable, switching to fallback immediately.");
         clearTimeout(forceReportTimeout);
         await handleFallback();
     }
  };

  return (
    <div className="flex flex-col items-center min-h-screen bg-[#f8fafc] w-full pt-12 relative">
      
      {/* Icon Top */}
      <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center mb-6">
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8 text-emerald-500">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
        </svg>
      </div>

      {/* Main Titles */}
      <h1 className="text-3xl font-bold text-slate-900 mb-2">HAMD 抑郁量表 AI 评估</h1>
      <p className="text-slate-500 mb-8">全自动 AI 语音交互心理评估，覆盖汉密尔顿抑郁量表全部24项指标。</p>

      {/* Main Card */}
      <div className="w-full max-w-xl bg-white rounded-[2rem] shadow-xl shadow-slate-200/60 p-8 flex flex-col items-center min-h-[400px] relative overflow-hidden transition-all duration-300">
         
         {/* Overlay for Processing */}
         {status === 'processing' && (
             <div className="absolute inset-0 bg-white/90 z-20 flex flex-col items-center justify-center backdrop-blur-sm animate-in fade-in duration-300">
                 <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-6"></div>
                 <h3 className="text-xl font-bold text-slate-800">正在生成报告...</h3>
                 <p className="text-slate-500 mt-2">正在分析对话内容并计算分数</p>
                 <p className="text-slate-400 text-sm mt-4">可能需要几秒钟，请稍候</p>
             </div>
         )}

         {/* Live Indicator */}
         <div className="flex items-center gap-2 mb-12">
            <span className={`w-2.5 h-2.5 rounded-full ${status === 'connected' ? 'bg-emerald-500 animate-pulse' : (status === 'error' ? 'bg-red-500' : 'bg-yellow-500')}`}></span>
            <span className="text-sm font-semibold text-slate-400 tracking-wide">
                {status === 'connecting' && `连接中... ${retryCount > 0 ? `(重试 ${retryCount})` : ''}`}
                {status === 'connected' && '实时会话中'}
                {status === 'processing' && '计算中...'}
                {status === 'error' && '连接中断'}
            </span>
         </div>

         {/* Center Status Text */}
         <div className="flex-1 flex flex-col items-center justify-center w-full">
             <h2 className="text-2xl font-semibold text-slate-700 mb-8 transition-all duration-500 text-center">
                {status === 'connecting' && "正在建立连接..."}
                {status === 'error' && "连接失败，请刷新重试"}
                {status === 'connected' && (
                    !hasAiSpoken 
                        ? "AI 医生准备中..." 
                        : (isAiSpeaking ? "医生正在说话..." : "正在聆听...")
                )}
                {status === 'processing' && "评估结束，正在生成结果..."}
             </h2>

             {/* Waveform Visualization Area */}
             <div className="h-16 w-full flex items-center justify-center px-4 transition-opacity duration-300" style={{ opacity: status === 'processing' ? 0.3 : 1 }}>
                 <Waveform 
                    isListening={status === 'connected' && hasAiSpoken} 
                    isAiSpeaking={isAiSpeaking}
                    analyzerRef={inputAnalyzerRef} 
                 />
             </div>
         </div>

         {/* Loading Dots (Blue) */}
         <div className="flex gap-2 mt-8">
            <div className={`w-2 h-2 rounded-full bg-blue-500 ${status === 'connected' ? 'animate-bounce' : 'opacity-20'}`} style={{animationDelay: '0ms'}}></div>
            <div className={`w-2 h-2 rounded-full bg-blue-500 ${status === 'connected' ? 'animate-bounce' : 'opacity-20'}`} style={{animationDelay: '150ms'}}></div>
            <div className={`w-2 h-2 rounded-full bg-blue-500 ${status === 'connected' ? 'animate-bounce' : 'opacity-20'}`} style={{animationDelay: '300ms'}}></div>
            <div className={`w-2 h-2 rounded-full bg-blue-500 ${status === 'connected' ? 'animate-bounce' : 'opacity-20'}`} style={{animationDelay: '450ms'}}></div>
            <div className={`w-2 h-2 rounded-full bg-blue-500 ${status === 'connected' ? 'animate-bounce' : 'opacity-20'}`} style={{animationDelay: '600ms'}}></div>
         </div>

      </div>

      {/* Exit Button or Recovery Buttons */}
      {status === 'error' ? (
          <div className="flex gap-4 mt-8">
              <button onClick={onExit} className="px-6 py-2 rounded-full border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 text-sm font-medium transition-all">
                  返回首页
              </button>
              {transcriptRef.current.length > 10 && (
                  <button onClick={handleGracefulExit} className="px-6 py-2 rounded-full bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium shadow-md transition-all">
                      尝试生成报告 (Recovery)
                  </button>
              )}
          </div>
      ) : (
        <button 
            onClick={handleGracefulExit}
            disabled={status === 'processing' || status === 'connecting'}
            className={`mt-8 px-6 py-2 rounded-full text-sm font-medium transition-all ${
                status === 'processing' 
                ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                : 'bg-white text-slate-500 hover:text-red-600 hover:bg-red-50 border border-transparent hover:border-red-100 shadow-sm'
            }`}
        >
            {status === 'processing' ? '正在结束...' : '结束测评 / 生成报告'}
        </button>
      )}

    </div>
  );
};

export default LiveSession;