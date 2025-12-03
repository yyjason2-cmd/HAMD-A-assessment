import React from 'react';
import { AssessmentReport, HamdItemResult } from '../types';
import { HAMD_ITEMS_INFO } from '../constants';

interface ReportProps {
  data: AssessmentReport;
  onRestart: () => void;
}

const getScoreLabel = (score: number) => {
    if (score === 0) return "无";
    if (score === 1) return "轻";
    if (score === 2) return "中";
    if (score === 3) return "重";
    if (score === 4) return "极重";
    return "";
};

const Report: React.FC<ReportProps> = ({ data, onRestart }) => {
  // Merge the static item names with the dynamic scores
  const mergedItems = data.items.map(item => {
    const info = HAMD_ITEMS_INFO.find(i => i.id === item.id);
    return {
        ...item,
        name: info ? info.name : `Item ${item.id}`
    };
  }).sort((a, b) => a.id - b.id);

  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto">
        <div className="bg-white shadow-xl rounded-2xl overflow-hidden border border-slate-200">
            {/* Header */}
            <div className="bg-gradient-to-r from-blue-600 to-indigo-700 px-8 py-8 text-white">
                <h1 className="text-3xl font-bold">测评报告 (Assessment Report)</h1>
                <p className="mt-2 text-blue-100 opacity-80">Hamilton Depression Rating Scale (HAMD-24)</p>
            </div>

            {/* Summary Card */}
            <div className="p-8 border-b border-slate-100">
                <div className="flex flex-col md:flex-row gap-8">
                    <div className="flex-1">
                        <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-2">医生总结 / Clinical Summary</h3>
                        <p className="text-slate-700 leading-relaxed text-lg">
                            {data.summary}
                        </p>
                    </div>
                    <div className="md:w-64 flex flex-col items-center justify-center bg-slate-50 rounded-xl p-6 border border-slate-100">
                        <span className="text-sm text-slate-500 font-medium">总分 Total Score</span>
                        <span className={`text-5xl font-extrabold my-2 ${
                            data.totalScore < 8 ? 'text-green-500' :
                            data.totalScore < 20 ? 'text-yellow-500' :
                            data.totalScore < 35 ? 'text-orange-500' : 'text-red-500'
                        }`}>
                            {data.totalScore}
                        </span>
                        <span className="inline-block px-3 py-1 bg-slate-200 text-slate-600 rounded-full text-xs font-bold mt-2">
                            {data.severity}
                        </span>
                    </div>
                </div>
            </div>

            {/* Detailed Table */}
            <div className="p-8 bg-white">
                <h3 className="text-lg font-bold text-slate-800 mb-6 flex items-center">
                    <span className="w-1 h-6 bg-blue-500 rounded-full mr-3"></span>
                    详细评分 (Detailed Scores)
                </h3>
                
                <div className="overflow-x-auto">
                    <table className="min-w-full text-left text-sm whitespace-nowrap">
                        <thead className="uppercase tracking-wider border-b-2 border-slate-100">
                            <tr>
                                <th scope="col" className="px-6 py-4 text-slate-400 font-bold">ID</th>
                                <th scope="col" className="px-6 py-4 text-slate-400 font-bold">项目 (Item)</th>
                                <th scope="col" className="px-6 py-4 text-slate-400 font-bold text-center">分值 (Score)</th>
                                <th scope="col" className="px-6 py-4 text-slate-400 font-bold">评估理由 (Reason)</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {mergedItems.map((item) => (
                                <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                                    <td className="px-6 py-4 font-mono text-slate-400">#{item.id}</td>
                                    <td className="px-6 py-4 font-medium text-slate-700">
                                        {item.id}. {item.name}
                                    </td>
                                    <td className="px-6 py-4 text-center">
                                        <div className="flex flex-col items-center justify-center">
                                            <span className={`inline-flex items-center justify-center w-8 h-8 rounded-full font-bold shadow-sm ${
                                                item.score === 0 ? 'bg-slate-100 text-slate-400' :
                                                item.score <= 2 ? 'bg-yellow-100 text-yellow-700' :
                                                'bg-red-100 text-red-700'
                                            }`}>
                                                {item.score}
                                            </span>
                                            <span className="text-xs text-slate-400 mt-1 scale-90">
                                                {getScoreLabel(item.score)}
                                            </span>
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 text-slate-600 whitespace-normal max-w-xs">
                                        {item.reason}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Actions */}
            <div className="bg-slate-50 px-8 py-6 border-t border-slate-200 flex justify-end">
                <button 
                    onClick={onRestart}
                    className="px-6 py-3 bg-white border border-slate-300 text-slate-700 font-semibold rounded-lg shadow-sm hover:bg-slate-50 hover:shadow transition-all"
                >
                    返回首页 (Back to Home)
                </button>
            </div>
        </div>
      </div>
    </div>
  );
};

export default Report;