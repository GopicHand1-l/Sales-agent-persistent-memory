import { GoogleGenAI } from "@google/genai";

let _ai: GoogleGenAI | null = null;

function getAI(): GoogleGenAI {
  if (!_ai) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.warn("WARNING: GEMINI_API_KEY environment variable is not defined, falling back to empty key");
    }
    _ai = new GoogleGenAI({
      apiKey: apiKey || "",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return _ai;
}

/**
 * Centrally managed GoogleGenAI client with required telemetry agent header.
 * Lazy initialized on first property access.
 */
export const ai = new Proxy({} as GoogleGenAI, {
  get(target, prop, receiver) {
    const client = getAI();
    
    // Intercept client.models to inject robust fallback/retry on generateContent
    if (prop === "models") {
      const modelsService = client.models;
      return new Proxy(modelsService, {
        get(modelsTarget, modelsProp, modelsReceiver) {
          const value = Reflect.get(modelsTarget, modelsProp, modelsReceiver);
          
          if (modelsProp === "generateContent" && typeof value === "function") {
            const originalGenerate = value.bind(modelsTarget);
            
            return async function (params: any, ...args: any[]) {
              let attempts = 0;
              const maxAttempts = 3;
              const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
              
              while (true) {
                try {
                  return await originalGenerate(params, ...args);
                } catch (err: any) {
                  attempts++;
                  const errorStr = (JSON.stringify(err) + " " + String(err) + " " + (err.message || "")).toUpperCase();
                  const isUnavailable = errorStr.includes("503") || 
                                        errorStr.includes("UNAVAILABLE") || 
                                        errorStr.includes("HIGH DEMAND") || 
                                        errorStr.includes("OVERLOADED") ||
                                        errorStr.includes("RESOURCE_EXHAUSTED");
                  
                  if (isUnavailable) {
                    if (params && params.model === "gemini-3.5-flash") {
                      console.warn(`WARNING: gemini-3.5-flash represents temporary overload. Falling back to gemini-flash-latest (attempt ${attempts}/${maxAttempts})`);
                      params = { ...params, model: "gemini-flash-latest" };
                      await delay(500 * attempts);
                      continue;
                    } else if (params && params.model === "gemini-flash-latest") {
                      console.warn(`WARNING: gemini-flash-latest represents overload. Falling back to gemini-3.1-flash-lite (attempt ${attempts}/${maxAttempts})`);
                      params = { ...params, model: "gemini-3.1-flash-lite" };
                      await delay(1000 * attempts);
                      continue;
                    }
                  }
                  
                  if (attempts >= maxAttempts) {
                    console.error("CRITICAL: All fallback and retry attempts to Gemini API exhausted.", err);
                    throw err;
                  }
                  
                  console.warn(`WARNING: Gemini API transient request error (attempt ${attempts}/${maxAttempts}): ${err?.message || err}. Retrying in ${1000 * attempts}ms...`);
                  await delay(1000 * attempts);
                }
              }
            };
          }
          
          if (typeof value === "function") {
            return value.bind(modelsTarget);
          }
          return value;
        }
      });
    }
    
    const value = Reflect.get(client, prop, receiver);
    if (typeof value === "function") {
      return value.bind(client);
    }
    return value;
  }
});
