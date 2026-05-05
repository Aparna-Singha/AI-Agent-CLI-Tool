import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";
import * as readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import path from "node:path";
import {
  AGENT_RESPONSE_SCHEMA,
  DEFAULT_MODEL,
  MAX_AGENT_STEPS,
  OUTPUT_FOLDER_NAME,
  STEP_ENUM,
  WELCOME_MESSAGE,
  buildSystemPrompt
} from "./prompts.js";
import { getProjectRoot, getToolGuide, runTool } from "./tools.js";

dotenv.config();

const MODEL_NAME = (process.env.GEMINI_MODEL || DEFAULT_MODEL).trim();
const PROJECT_ROOT = getProjectRoot();

const NEXT_STEP_RULES = {
  START: ["THINK"],
  THINK: ["TOOL", "OUTPUT"],
  TOOL: ["OBSERVE"],
  OBSERVE: ["THINK", "OUTPUT"],
  OUTPUT: []
};

function printDivider(label) {
  const line = "=".repeat(18);
  console.log(`\n${line} ${label} ${line}`);
}

function printStep(step, content, extras = []) {
  printDivider(step);
  console.log(content || "(no content)");

  for (const extra of extras) {
    if (extra) {
      console.log(extra);
    }
  }
}

function isExitInput(value) {
  return ["exit", "quit"].includes(value.trim().toLowerCase());
}

function extractJsonObject(rawText) {
  if (typeof rawText !== "string") {
    return null;
  }

  const trimmed = rawText.trim();

  if (!trimmed) {
    return null;
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);

    if (!match) {
      return null;
    }

    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

function extractResponseText(response) {
  if (typeof response?.text === "string" && response.text.trim()) {
    return response.text;
  }

  return "";
}

function buildGeminiContents(history) {
  return history
    .map((entry, index) => {
      const roleLabel = entry.role === "assistant" ? "MODEL" : "USER";
      return `Turn ${index + 1} | ${roleLabel}\n${entry.content}`;
    })
    .join("\n\n");
}

function normalizeAgentStep(value, expectedSteps) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {
      step: expectedSteps[0],
      content: `Recovery mode: expected ${expectedSteps.join(" or ")} but did not receive a valid JSON object.`,
      tool_name: "",
      tool_args: {}
    };
  }

  const step = String(value.step || "").trim().toUpperCase();
  const content = typeof value.content === "string" ? value.content.trim() : "";
  const toolName = typeof value.tool_name === "string" ? value.tool_name.trim() : "";
  const toolArgs =
    value.tool_args && typeof value.tool_args === "object" && !Array.isArray(value.tool_args)
      ? value.tool_args
      : {};

  if (!STEP_ENUM.includes(step) || !expectedSteps.includes(step)) {
    return {
      step: expectedSteps[0],
      content: `Recovery mode: the next valid step is ${expectedSteps.join(" or ")}.`,
      tool_name: "",
      tool_args: {}
    };
  }

  if (step === "TOOL" && !toolName) {
    return {
      step: "THINK",
      content: "Recovery mode: I need to choose a valid tool before I can continue.",
      tool_name: "",
      tool_args: {}
    };
  }

  return {
    step,
    content,
    tool_name: step === "TOOL" ? toolName : "",
    tool_args: step === "TOOL" ? toolArgs : {}
  };
}

function serializeObservation(observation) {
  return JSON.stringify(observation, null, 2);
}

async function requestAgentStep(client, history, expectedSteps) {
  try {
    const response = await client.models.generateContent({
      model: MODEL_NAME,
      contents: buildGeminiContents(history),
      config: {
        systemInstruction: buildSystemPrompt({
          expectedSteps,
          toolGuide: getToolGuide(),
          outputFolderName: OUTPUT_FOLDER_NAME,
          maxSteps: MAX_AGENT_STEPS
        }),
        temperature: 0.2,
        maxOutputTokens: 800,
        responseMimeType: "application/json",
        responseJsonSchema: AGENT_RESPONSE_SCHEMA
      }
    });

    const parsed = extractJsonObject(extractResponseText(response));
    return normalizeAgentStep(parsed, expectedSteps);
  } catch (error) {
    return {
      step: expectedSteps[0],
      content: `Recovery mode: model call failed with "${error instanceof Error ? error.message : String(error)}".`,
      tool_name: "",
      tool_args: {}
    };
  }
}

function createConversationHistory(userGoal) {
  return [
    {
      role: "user",
      content: [
        "User build request:",
        userGoal,
        "",
        "Follow the visible agent loop and create real files when needed."
      ].join("\n")
    }
  ];
}

async function runAgentLoop(client, userGoal) {
  const history = createConversationHistory(userGoal);
  let expectedSteps = ["START", "THINK"];

  for (let stepCount = 1; stepCount <= MAX_AGENT_STEPS; stepCount += 1) {
    const agentStep = await requestAgentStep(client, history, expectedSteps);
    history.push({
      role: "assistant",
      content: JSON.stringify(agentStep)
    });

    if (agentStep.step === "TOOL") {
      printStep(agentStep.step, agentStep.content, [
        `tool_name: ${agentStep.tool_name}`,
        `tool_args: ${JSON.stringify(agentStep.tool_args)}`
      ]);

      const observation = await runTool(agentStep.tool_name, agentStep.tool_args);
      history.push({
        role: "user",
        content: `Tool observation:\n${serializeObservation(observation)}`
      });

      printStep("TOOL RESULT", serializeObservation(observation));
      expectedSteps = ["OBSERVE"];
      continue;
    }

    printStep(agentStep.step, agentStep.content);

    if (agentStep.step === "OUTPUT") {
      return;
    }

    expectedSteps = NEXT_STEP_RULES[agentStep.step] || ["THINK"];
  }

  printStep(
    "OUTPUT",
    [
      "The agent reached the maximum step limit before finishing.",
      `Please inspect the generated files in ${path.join(PROJECT_ROOT, OUTPUT_FOLDER_NAME)} and try a shorter follow-up task if needed.`
    ].join("\n")
  );
}

async function promptForGoal(rl, pendingGoal = "") {
  if (pendingGoal.trim()) {
    return pendingGoal.trim();
  }

  return rl.question("\nWhat do you want to build?\n> ");
}

async function main() {
  console.log(WELCOME_MESSAGE);

  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    console.error(
      [
        "",
        "Missing GEMINI_API_KEY.",
        "Create a .env file in the project root and add:",
        "GEMINI_API_KEY=your_gemini_api_key_here",
        `GEMINI_MODEL=${DEFAULT_MODEL}`
      ].join("\n")
    );
    process.exitCode = 1;
    return;
  }

  const client = new GoogleGenAI({ apiKey });
  const rl = readline.createInterface({ input, output });
  const initialArgGoal = process.argv.slice(2).join(" ").trim();
  const singleRunMode = Boolean(initialArgGoal) || !input.isTTY || !output.isTTY;
  let pendingGoal = initialArgGoal;

  try {
    while (true) {
      const userGoal = (await promptForGoal(rl, pendingGoal)).trim();
      pendingGoal = "";

      if (!userGoal) {
        console.log("Please enter a task or type exit.");
        continue;
      }

      if (isExitInput(userGoal)) {
        console.log("Session closed.");
        break;
      }

      await runAgentLoop(client, userGoal);

      if (singleRunMode) {
        break;
      }

      const nextAction = (
        await rl.question('\nType another request, or type "exit" to quit.\n> ')
      ).trim();

      if (!nextAction) {
        continue;
      }

      if (isExitInput(nextAction)) {
        console.log("Session closed.");
        break;
      }

      pendingGoal = nextAction;
    }
  } finally {
    rl.close();
  }
}

main().catch((error) => {
  console.error("Fatal error:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
