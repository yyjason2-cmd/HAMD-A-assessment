import React, { useEffect, useRef } from 'react';

interface WaveformProps {
  isListening: boolean;
  isAiSpeaking: boolean;
  analyzerRef: React.MutableRefObject<AnalyserNode | null>;
}

const Waveform: React.FC<WaveformProps> = ({ isListening, isAiSpeaking, analyzerRef }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const requestRef = useRef<number>(0);

  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    
    ctx.clearRect(0, 0, width, height);

    if (!isListening || !analyzerRef.current) {
        // Draw a flat line to indicate idle/muted but ready state
        ctx.beginPath();
        ctx.moveTo(0, height / 2);
        ctx.lineTo(width, height / 2);
        ctx.strokeStyle = '#e2e8f0'; // slate-200
        ctx.lineWidth = 2;
        ctx.stroke();
        
        // Keep the loop running so it updates immediately when isListening becomes true
        requestRef.current = requestAnimationFrame(draw);
        return;
    }

    const analyzer = analyzerRef.current;
    const bufferLength = analyzer.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    analyzer.getByteFrequencyData(dataArray);

    const barWidth = 6;
    const gap = 4;
    const barCount = Math.floor(width / (barWidth + gap));
    
    const center = Math.floor(barCount / 2);

    for (let i = 0; i < barCount; i++) {
        const dataIndex = Math.floor((Math.abs(i - center) / center) * (bufferLength / 2));
        const value = dataArray[dataIndex];
        
        const percent = value / 255;
        const barHeight = Math.max(4, percent * height * 0.8);

        const x = i * (barWidth + gap) + (width - (barCount * (barWidth + gap))) / 2;
        const y = (height - barHeight) / 2;

        ctx.fillStyle = isAiSpeaking ? '#e2e8f0' : '#3b82f6';
        
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, 4);
        ctx.fill();
    }
    
    requestRef.current = requestAnimationFrame(draw);
  };

  useEffect(() => {
    draw();
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [isListening, isAiSpeaking]);

  return (
    <canvas 
      ref={canvasRef} 
      width={400} 
      height={64} 
      className="w-full h-full"
    />
  );
};

export default Waveform;