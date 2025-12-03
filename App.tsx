import React, { useState } from 'react';
import { AppState, AssessmentReport } from './types';
import LiveSession from './components/LiveSession';
import Report from './components/Report';

const App: React.FC = () => {
  const [appState, setAppState] = useState<AppState>(AppState.INTRO);
  const [reportData, setReportData] = useState<AssessmentReport | null>(null);

  const startAssessment = () => {
    setAppState(AppState.ASSESSMENT);
  };

  const handleAssessmentComplete = (report: AssessmentReport) => {
    setReportData(report);
    setAppState(AppState.REPORT);
  };

  const handleExit = () => {
    setAppState(AppState.INTRO);
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] font-sans text-slate-900 flex flex-col items-center">
      {/* Global Header/Logo area - visible in Intro */}
      {appState === AppState.INTRO && (
        <div className="flex flex-col items-center justify-center min-h-screen p-6 w-full max-w-4xl">
            
            {/* Icon */}
            <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center mb-6">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-8 h-8 text-emerald-500">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                </svg>
            </div>

            {/* Title */}
            <h1 className="text-4xl md:text-5xl font-extrabold text-slate-900 mb-6 text-center tracking-tight">
                HAMD 抑郁量表 AI 评估
            </h1>

            {/* Subtitle */}
            <p className="text-slate-500 text-lg md:text-xl text-center max-w-2xl leading-relaxed mb-12">
                全自动 AI 语音交互心理评估，覆盖汉密尔顿抑郁量表全部24项指标。
                <br />
                <span className="text-base opacity-80 mt-2 block">
                    采用谷歌 Gemini Pro 模型驱动，提供专业、私密的心理健康分析。
                </span>
            </p>
            
            {/* Action Card */}
            <div className="bg-white p-2 rounded-3xl shadow-xl shadow-slate-200/50 w-full max-w-md transform transition-all hover:scale-105 duration-300">
                <button 
                    onClick={startAssessment}
                    className="w-full py-6 bg-slate-900 text-white text-xl font-bold rounded-2xl hover:bg-slate-800 transition-colors flex items-center justify-center gap-3"
                >
                    <span className="relative flex h-3 w-3">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-3 w-3 bg-sky-500"></span>
                    </span>
                    开始语音测评
                </button>
            </div>
            
            <p className="text-slate-400 text-sm mt-8">
                需要麦克风权限 • 建议佩戴耳机以获得最佳效果
            </p>
        </div>
      )}

      {appState === AppState.ASSESSMENT && (
        <LiveSession 
            onComplete={handleAssessmentComplete} 
            onExit={handleExit} 
        />
      )}

      {appState === AppState.REPORT && reportData && (
        <Report 
            data={reportData} 
            onRestart={handleExit} 
        />
      )}
    </div>
  );
};

export default App;