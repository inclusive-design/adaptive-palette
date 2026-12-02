/*
 * Copyright The Adaptive Palette copyright holders
 * See the AUTHORS.md file at the top-level directory of this distribution and at
 * https://github.com/inclusive-design/adaptive-palette/raw/main/AUTHORS.md.
 *
 * Licensed under the New BSD license. You may not use this file except in
 * compliance with this License.
 *
 * You may obtain a copy of the License at
 * https://github.com/inclusive-design/adaptive-palette/blob/main/LICENSE
 */

import fs from "node:fs";
import http from "node:http";
import { describe, expect, test } from "vitest";
import { renderPromptLines, renderTemplate } from "../src/client/utils/PromptUtils.ts";
import {
  COLUMNS, NUM_BATCH, ROW_COLUMNS, api, chatMessages, gpuUse, installedName, isSentenceLine, isWordLine, ollamaAssets,
  parseMacGpu, parseNvidiaSmi, parseWindowsGpu, resultValues, spreadsheetRow, streamChat, wordMessages
} from "./responseTimeTest.cjs";

const config = JSON.parse(fs.readFileSync(new URL("../public/config.json", import.meta.url), "utf8"));
const section = config.telegraphicTranslation;

// Start a server on an arbitrary free port and hand back its base URL.
function listen (server) {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve(`http://127.0.0.1:${server.address().port}`);
    });
  });
}

describe("chatMessages", () => {
  test("renders the Make Sentence prompts as the app does", () => {
    const values = {
      numSentences: String(section.numSentences), telegraphicMessage: "want drink water",
      attributes: "", aboutMe: ""
    };
    expect(chatMessages(section, "want drink water")).toEqual([
      { role: "system", content: renderTemplate(section.systemPrompt.en, values) },
      { role: "user", content: renderPromptLines(section.userPrompt.en, values) }
    ]);
  });

  test("drops the empty attributes and About Me lines", () => {
    expect(chatMessages(section, "want drink water")[1].content).toBe("Telegraphic message: want drink water");
  });
});

describe("wordMessages", () => {
  test("asks for twice as many words as there are slots, and at least 5", () => {
    const words = (numSuggestions) => ({ numSuggestions, systemPrompt: "{{numWords}}", userPrompt: "{{message}}" });
    expect(wordMessages(words(5), "go")[0].content).toBe("10");
    expect(wordMessages(words(2), "go")[0].content).toBe("5");
  });

  test("fills the English prompts and drops the empty attributes and About Me lines", () => {
    const [system, user] = wordMessages(config.wordPrediction, "want drink water");
    expect(system.content).not.toContain("{{");
    expect(user.content).toBe("Message so far: want drink water");
  });

  test("uses the Make Sentence model, the one the test loads", () => {
    expect(config.wordPrediction.model).toBe(section.model);
  });
});

describe("isSentenceLine", () => {
  test("takes a sentence, numbered or not", () => {
    expect(isSentenceLine("1. I want to drink water.")).toBe(true);
    expect(isSentenceLine("2) Can I have water?")).toBe(true);
    expect(isSentenceLine("I want water.")).toBe(true);
  });

  test("skips a blank line, a preamble and a Swedish words line", () => {
    expect(isSentenceLine("  ")).toBe(false);
    expect(isSentenceLine("Here are the sentences:")).toBe(false);
    expect(isSentenceLine("> Jag=jag | vill=vilja | .")).toBe(false);
  });
});

describe("isWordLine", () => {
  test("takes a word or two, with or without a list marker", () => {
    expect(isWordLine("water")).toBe(true);
    expect(isWordLine("- ice cream")).toBe(true);
    expect(isWordLine("3. \"juice\".")).toBe(true);
  });

  test("skips a blank line, a preamble and a phrase", () => {
    expect(isWordLine("")).toBe(false);
    expect(isWordLine("Here are the words:")).toBe(false);
    expect(isWordLine("a glass of water")).toBe(false);
  });
});

describe("api", () => {
  test("drops the connection when its signal fires, as the app cancels a request", async () => {
    let dropped;
    const closed = new Promise((resolve) => {
      dropped = resolve;
    });
    // Never answers, like an Ollama still reading the prompt.
    const server = http.createServer((request, response) => response.on("close", dropped));
    const host = await listen(server);
    try {
      await expect(api(host, "chat", {}, undefined, AbortSignal.timeout(50))).rejects.toThrow();
      await closed;
    } finally {
      server.close();
    }
  });
});

describe("streamChat", () => {
  test("times each line of the answer and returns Ollama's last chunk", async () => {
    const reply = [
      { message: { content: "1. I want" }, done: false },
      { message: { content: " water.\n2. Can I" }, done: false },
      { message: { content: " have water?" }, done: false },
      { message: { content: "" }, done: true, total_duration: 3e9 }
    ].map((chunk) => `${JSON.stringify(chunk)}\n`).join("");
    // The second line arrives 50 ms after the first, cut mid-chunk as a network may cut it.
    const cut = reply.indexOf("have water");
    let sent;
    const server = http.createServer(async (request, response) => {
      let body = "";
      for await (const data of request) {
        body += data;
      }
      sent = JSON.parse(body);
      response.write(reply.slice(0, cut));
      setTimeout(() => response.end(reply.slice(cut)), 50);
    });
    const host = await listen(server);
    try {
      const result = await streamChat(host, { model: "gemma4:12b", messages: [] });
      expect(sent.stream).toBe(true);
      expect(result.reply).toMatchObject({ done: true, total_duration: 3e9 });
      expect(result.lines.map(({ text }) => text)).toEqual(["1. I want water.", "2. Can I have water?"]);
      expect(result.lines[1].ms - result.lines[0].ms).toBeGreaterThanOrEqual(40);
      expect(result.ms).toBe(result.lines[1].ms);
    } finally {
      server.close();
    }
  });

  test("rejects with Ollama's error", async () => {
    const server = http.createServer((request, response) => {
      response.statusCode = 404;
      response.end("{\"error\":\"model 'gemma4:12b' not found\"}");
    });
    const host = await listen(server);
    try {
      await expect(streamChat(host, { model: "gemma4:12b", messages: [] })).rejects.toThrow("model 'gemma4:12b' not found");
    } finally {
      server.close();
    }
  });
});

describe("parseMacGpu", () => {
  test("reports shared memory on Apple Silicon", () => {
    const json = JSON.stringify({ SPDisplaysDataType: [{ sppci_model: "Apple M2 Pro" }] });
    expect(parseMacGpu(json)).toEqual({ gpu: "Apple M2 Pro", vram: "shared" });
  });

  test("lists every GPU and takes the dedicated memory", () => {
    const json = JSON.stringify({
      SPDisplaysDataType: [
        { sppci_model: "Intel UHD Graphics 630", spdisplays_vram_shared: "1536 MB" },
        { sppci_model: "AMD Radeon Pro 5500M", spdisplays_vram: "8 GB" }
      ]
    });
    expect(parseMacGpu(json)).toEqual({ gpu: "Intel UHD Graphics 630 + AMD Radeon Pro 5500M", vram: "8" });
  });

  test("takes the largest memory, whichever GPU is listed first", () => {
    const json = JSON.stringify({
      SPDisplaysDataType: [
        { sppci_model: "Intel UHD Graphics 630", spdisplays_vram: "1536 MB" },
        { sppci_model: "AMD Radeon Pro 5500M", spdisplays_vram: "8 GB" }
      ]
    });
    expect(parseMacGpu(json).vram).toBe("8");
  });

  test("converts MB to GB", () => {
    const json = JSON.stringify({ SPDisplaysDataType: [{ sppci_model: "Radeon", spdisplays_vram: "2048 MB" }] });
    expect(parseMacGpu(json).vram).toBe("2");
  });
});

describe("parseWindowsGpu", () => {
  test("reads one GPU, which PowerShell prints as an object", () => {
    const json = JSON.stringify({ Name: "Intel(R) UHD Graphics", AdapterRAM: 1073741824 });
    expect(parseWindowsGpu(json)).toEqual({ gpu: "Intel(R) UHD Graphics", vram: "1" });
  });

  test("lists every GPU and takes the largest memory", () => {
    const json = JSON.stringify([
      { Name: "Intel(R) UHD Graphics", AdapterRAM: 1073741824 },
      { Name: "AMD Radeon RX 6600", AdapterRAM: 4293918720 }
    ]);
    expect(parseWindowsGpu(json)).toEqual({ gpu: "Intel(R) UHD Graphics + AMD Radeon RX 6600", vram: "4" });
  });

  test("reports unknown memory when none is given", () => {
    expect(parseWindowsGpu(JSON.stringify({ Name: "Basic Display", AdapterRAM: null })).vram).toBe("unknown");
  });
});

describe("parseNvidiaSmi", () => {
  test("reads the first GPU's name and memory", () => {
    expect(parseNvidiaSmi("NVIDIA GeForce RTX 3060, 12288 MiB\n")).toEqual({ gpu: "NVIDIA GeForce RTX 3060", vram: "12" });
  });

  test("reports unknown memory when nvidia-smi gives none", () => {
    expect(parseNvidiaSmi("NVIDIA GeForce MX150, [N/A]\n").vram).toBe("unknown");
  });
});

describe("installedName", () => {
  test("matches a name without a tag to its :latest", () => {
    expect(installedName(["gemma4:latest"], "gemma4")).toBe("gemma4:latest");
  });

  test("matches the exact name, and nothing else", () => {
    expect(installedName(["gemma4:12b"], "gemma4:12b")).toBe("gemma4:12b");
    expect(installedName(["gemma4:12b"], "gemma4")).toBeUndefined();
  });
});

describe("gpuUse", () => {
  test("is the share of the model in GPU memory", () => {
    const ps = { models: [{ name: "gemma4:12b", size: 10e9, size_vram: 4e9 }] };
    expect(gpuUse(ps, "gemma4:12b")).toBe("40% GPU");
  });

  test("finds a model named without a tag", () => {
    expect(gpuUse({ models: [{ name: "gemma4:latest", size: 10e9, size_vram: 10e9 }] }, "gemma4")).toBe("100% GPU");
  });

  test("is unknown when the model is not loaded", () => {
    expect(gpuUse({ models: [] }, "gemma4:12b")).toBe("unknown");
  });
});

describe("ollamaAssets", () => {
  test("picks the macOS archive", () => {
    expect(ollamaAssets("darwin", "arm64", "Apple M2")).toEqual(["ollama-darwin.tgz"]);
  });

  test("adds ROCm for an AMD GPU on Windows", () => {
    expect(ollamaAssets("win32", "x64", "AMD Radeon RX 6600"))
      .toEqual(["ollama-windows-amd64.zip", "ollama-windows-amd64-rocm.zip"]);
  });

  test("picks the plain Windows archive otherwise", () => {
    expect(ollamaAssets("win32", "x64", "NVIDIA GeForce RTX 3060")).toEqual(["ollama-windows-amd64.zip"]);
    expect(ollamaAssets("win32", "arm64", "Qualcomm Adreno")).toEqual(["ollama-windows-arm64.zip"]);
  });

  test("refuses other platforms", () => {
    expect(() => ollamaAssets("linux", "x64", "")).toThrow();
  });
});

describe("resultValues", () => {
  const specs = { os: "macOS 15.6", cpu: "Apple M2 Pro", cores: 12, ram: 32, gpu: "Apple M2 Pro", vram: "shared" };
  // A `streamChat()` result: Ollama's last chunk, when the reply ended, and its lines.
  const streamed = (reply, ms, lines = []) => ({ reply, ms, lines: lines.map(([text, at]) => ({ text, ms: at })) });
  const round = {
    cold: streamed({ load_duration: 17.4e9, total_duration: 37.6e9, prompt_eval_count: 258, prompt_eval_duration: 14e9 }, 37650),
    warm: [
      streamed({ total_duration: 20.8e9, eval_count: 70, eval_duration: 7e9 }, 20850,
        [["1. I want to drink water.", 17200], ["2. Can I have water?", 20800]]),
      streamed({ total_duration: 21.2e9, eval_count: 70, eval_duration: 5e9 }, 21250,
        [["Here you go:", 15000], ["1. We go to the park tomorrow.", 17600]])
    ],
    afterSymbol: streamed({}, 25600),
    words: streamed({}, 10300, [["Here are the words:", 6000], ["juice", 7300], ["milk", 7600]])
  };
  const valuesOf = (rounds) => resultValues({ specs, gpuUse: "100% GPU", rounds, ollama: "0.40.18", toolVersion: "0.5.0" });

  test("has one value per column, in order", () => {
    const values = valuesOf([round]);
    expect(values).toEqual([
      "macOS 15.6", "Apple M2 Pro", "12", "32", "Apple M2 Pro", "shared", "100% GPU",
      "17.4", "37.6", "21", "25.6", "17.4", "7.3", "10.3",
      "Load 0, Cold total 0, Warm total 0, After a symbol 0, First sentence 0, First word 0, Word prediction 0",
      "18", "12", "0.40.18", "0.5.0"
    ]);
    expect(values).toHaveLength(COLUMNS.length);
  });

  test("takes the middle round, and the gap between the fastest and slowest", () => {
    const values = valuesOf([
      round, { ...round, afterSymbol: streamed({}, 27000) }, { ...round, afterSymbol: streamed({}, 24900) }
    ]);
    expect(values[COLUMNS.indexOf("After a symbol (s)")]).toBe("25.6");
    expect(values[COLUMNS.indexOf("Spread (s)")]).toContain("After a symbol 2.1,");
  });

  test("times First word to the end of the reply when no line is a word", () => {
    const values = valuesOf([{ ...round, words: streamed({}, 10300, [["Here are the words:", 6000]]) }]);
    expect(values[COLUMNS.indexOf("First word (s)")]).toBe("10.3");
  });

  test("marks the timings, spread and speeds failed when the model could not answer", () => {
    expect(valuesOf(undefined).slice(7, 17)).toEqual(Array(10).fill("failed"));
  });

  test("keeps tabs and newlines out of a value", () => {
    const values = resultValues({
      specs: { ...specs, gpu: "A\tB\nC" }, gpuUse: "unknown", rounds: undefined, ollama: "x", toolVersion: "y"
    });
    expect(values[4]).toBe("A B C");
  });
});

describe("spreadsheetRow", () => {
  const values = [
    "macOS 15.8.3", "Intel Core i7", "12", "32", "Radeon Pro Vega 16", "4", "0% GPU",
    "17.4", "37.6", "20.8", "25.6", "17.2", "7.3", "10.3", "Load 1.1, Cold total 0.9", "18", "10", "0.40.18", "0.5.0"
  ];

  test("puts the specs in one quoted cell, a line each, and the timings in their own", () => {
    const cells = spreadsheetRow(values).split("\t");
    expect(cells).toEqual([
      "\"OS: macOS 15.8.3\nCPU: Intel Core i7\nCores: 12\nRAM (GB): 32\nGPU: Radeon Pro Vega 16\nVRAM (GB): 4\"",
      "0% GPU", "17.4", "37.6", "20.8", "18", "10", "Ollama 0.40.18, tool 0.5.0",
      "25.6", "17.2", "7.3", "10.3", "Load 1.1, Cold total 0.9"
    ]);
    expect(cells).toHaveLength(ROW_COLUMNS.length);
  });

  test("doubles a quote mark inside the specs cell", () => {
    expect(spreadsheetRow(values.with(1, "Intel \"Core\""))).toContain("CPU: Intel \"\"Core\"\"");
  });

  test("keeps the first columns where the rows already in the spreadsheet have them", () => {
    expect(ROW_COLUMNS.slice(0, 8)).toEqual([
      "Computer", "GPU use", "Load (s)", "Cold total (s)", "Warm total (s)", "Prompt tok/s", "Output tok/s", "Versions"
    ]);
  });
});

describe("NUM_BATCH", () => {
  test("is the batch size the app sends", () => {
    const source = fs.readFileSync(new URL("../src/client/core/OllamaApi.ts", import.meta.url), "utf8");
    expect(source).toContain(`export const NUM_BATCH = ${NUM_BATCH};`);
  });
});
