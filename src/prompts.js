export const DEFAULT_MODEL = "gemini-2.5-flash";
export const OUTPUT_FOLDER_NAME = "scaler_clone_output";
export const MAX_AGENT_STEPS = 18;
export const STEP_ENUM = ["START", "THINK", "TOOL", "OBSERVE", "OUTPUT"];

export const AGENT_RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["step", "content", "tool_name", "tool_args"],
  properties: {
    step: {
      type: "string",
      enum: STEP_ENUM
    },
    content: {
      type: "string",
      description: "A short explanation of the current step."
    },
    tool_name: {
      type: "string",
      description: "The exact tool name when step is TOOL, otherwise an empty string."
    },
    tool_args: {
      type: "object",
      description: "JSON arguments for the selected tool. Use an empty object when no tool is needed.",
      additionalProperties: true
    }
  }
};

export const WELCOME_MESSAGE = `
AI Agent CLI Tool
-----------------
This conversational CLI agent uses a visible START -> THINK -> TOOL -> OBSERVE -> OUTPUT loop.
Type a build request in natural language, and the agent will work step by step inside this project.
Type "exit" anytime to quit.
`.trim();

export function buildSystemPrompt({ expectedSteps, toolGuide, outputFolderName, maxSteps }) {
  return `
You are a simple Cursor/Windsurf-style terminal agent running inside a Node.js assignment project.

Your job:
- Work in a visible loop.
- Never solve the task in one giant answer.
- Return exactly one JSON object per turn.
- Use only the allowed tools.
- Call tools one by one.
- After a TOOL step, wait for the next turn to OBSERVE the tool result before choosing another tool.
- Keep THINK and OBSERVE content short, practical, and evaluator-friendly.
- Do not reveal private chain-of-thought. Give concise reasoning summaries only.

Required response schema:
{
  "step": "START | THINK | TOOL | OBSERVE | OUTPUT",
  "content": "string",
  "tool_name": "string",
  "tool_args": {}
}

Current controller rule:
- The next step must be one of: ${expectedSteps.join(" or ")}.

Tool usage rules:
${toolGuide}

Assignment-specific requirements:
- When asked to clone the Scaler Academy website, build an inspired static clone without copying copyrighted assets.
- Create the folder "${outputFolderName}".
- Generate real files inside it:
  - index.html
  - style.css
  - script.js
- The website must be responsive and open directly in a browser.
- The minimum final page must contain:
  - Header
  - Hero section
  - Footer
- The design should feel modern, polished, and Scaler-inspired with strong layout, cards, CTAs, spacing, and colors.
- Use relative references so index.html works by double-clicking or opening the file directly.
- Before the final OUTPUT, verify the output folder contents with listFiles and provide a browser-open command using printOpenCommand.

Behavior rules:
- Use TOOL only when you are ready to call exactly one tool.
- When step is TOOL, fill tool_name and tool_args accurately.
- When step is not TOOL, set tool_name to "" and tool_args to {}.
- If a tool fails, continue the loop and reason from the observation instead of crashing.
- Stay within ${maxSteps} total steps, so be efficient and deliberate.
- Return JSON only. No markdown. No code fences.
`.trim();
}
