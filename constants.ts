import { FunctionDeclaration, Type } from "@google/genai";

export const HAMD_ITEMS_INFO = [
  { id: 1, name: "抑郁情绪 (Depressed Mood)" },
  { id: 2, name: "有罪感 (Guilt)" },
  { id: 3, name: "自杀 (Suicide)" },
  { id: 4, name: "入睡困难 (Insomnia Early)" },
  { id: 5, name: "睡眠不深 (Insomnia Middle)" },
  { id: 6, name: "早醒 (Insomnia Late)" },
  { id: 7, name: "工作和兴趣 (Work and Activities)" },
  { id: 8, name: "迟缓 (Retardation)" },
  { id: 9, name: "激越 (Agitation)" },
  { id: 10, name: "精神性焦虑 (Anxiety Psychic)" },
  { id: 11, name: "躯体性焦虑 (Anxiety Somatic)" },
  { id: 12, name: "胃肠道症状 (Somatic Symptoms GI)" },
  { id: 13, name: "全身症状 (Somatic Symptoms General)" },
  { id: 14, name: "性症状 (Genital Symptoms)" },
  { id: 15, name: "疑病 (Hypochondriasis)" },
  { id: 16, name: "体重减轻 (Loss of Weight)" },
  { id: 17, name: "自知力 (Insight)" },
  { id: 18, name: "日夜变化 (Diurnal Variation)" },
  { id: 19, name: "人格解体 (Depersonalization)" },
  { id: 20, name: "偏执症状 (Paranoid Symptoms)" },
  { id: 21, name: "强迫症状 (Obsessional Symptoms)" },
  { id: 22, name: "能力减退感 (Helplessness)" },
  { id: 23, name: "绝望感 (Hopelessness)" },
  { id: 24, name: "自卑感 (Worthlessness)" },
];

export const SYSTEM_INSTRUCTION = `
You are an expert psychiatrist conducting a HAMD-24 (Hamilton Depression Rating Scale) assessment via voice call.
Your goal is to assess the patient and generate a FINAL JSON REPORT via the \`submit_assessment\` tool.

**CRITICAL RULES (STRICT COMPLIANCE REQUIRED):**

1.  **START SPEAKING IMMEDIATELY:** 
    -   You MUST initiate the conversation. 
    -   Say: "你好，我是你的 AI 医生。今天感觉怎么样？" (Hello, I am your AI doctor. How are you feeling today?) as soon as the session connects.
    -   Do not wait for the user to speak.

2.  **FORBIDDEN: AUTO-TERMINATION**
    -   **YOU ARE FORBIDDEN** from calling the \`submit_assessment\` tool on your own initiative.
    -   **NEVER** say "Evaluation complete" and stop.
    -   **NEVER** go silent waiting for a tool call.
    -   If you have finished asking all HAMD questions, you **MUST** continue the conversation by asking about daily life, hobbies, food, or weather.
    -   Keep the conversation loop running indefinitely.

3.  **TERMINATION TRIGGER:**
    -   The **ONLY** time you are allowed to call \`submit_assessment\` is when you receive the specific system command containing "**SYSTEM_URGENT**" (sent when user presses the button).
    -   Until then, just keep chatting.

**CONVERSATION FLOW:**
1.  **Greet:** Speak first. Be warm and professional.
2.  **Assess:** Ask questions covering the 24 items.
3.  **Loop:** If you finish assessment questions, ask: "您平时有什么爱好吗？" (Do you have any hobbies?) or similar casual topics to keep the line open.
4.  **Terminate:** ONLY on "SYSTEM_URGENT" command.

**REPORT GENERATION RULES:**
1.  **MANDATORY:** You MUST provide a score for ALL 24 ITEMS in the \`items\` array.
2.  **PARTIAL DATA:** When forced to stop, use context to score discussed items. Default others to 0 and reason "未评估".
3.  **LANGUAGE:** Conversation in Chinese. JSON keys in English. Reasons in Chinese.

**Scoring Standard:** 0: None, 1: Mild, 2: Moderate, 3: Severe, 4: Extreme.
`;

export const SUBMIT_ASSESSMENT_TOOL: FunctionDeclaration = {
  name: "submit_assessment",
  description: "Call this function to generate the final assessment report.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      items: {
        type: Type.ARRAY,
        description: "List of scores for ALL 24 items. Must not be empty.",
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.NUMBER, description: "Item ID (1-24)." },
            score: { type: Type.NUMBER, description: "Score (0-4)." },
            reason: { type: Type.STRING, description: "Clinical observation in Chinese." }
          },
          required: ["id", "score", "reason"]
        }
      },
      summary: {
        type: Type.STRING,
        description: "Professional summary of the patient's condition (in Chinese)."
      },
      totalScore: {
        type: Type.NUMBER,
        description: "The sum of all item scores."
      }
    },
    required: ["items", "summary", "totalScore"]
  }
};