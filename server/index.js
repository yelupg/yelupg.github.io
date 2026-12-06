import http from "node:http";

globalThis.caches = globalThis.caches || {
  default: {
    async match() {
      return undefined;
    },
    async put() {
      return undefined;
    }
  }
};

const { default: worker } = await import("../worker/src/index.js");

const PORT = Number(process.env.PORT || 9000);
const MAX_BODY_BYTES = 64 * 1024;
const ENV = {
  DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY || "",
  DEEPSEEK_MODEL: process.env.DEEPSEEK_MODEL || "deepseek-flash",
  ALLOWED_ORIGINS:
    process.env.ALLOWED_ORIGINS ||
    "https://yelupg.github.io,http://127.0.0.1:8177,http://localhost:8177"
};

const server = http.createServer(async (request, response) => {
  if (request.url === "/health") {
    writeJson(response, 200, {
      ok: true,
      version: "custom-topic-v2",
      model: ENV.DEEPSEEK_MODEL,
      hasKey: Boolean(ENV.DEEPSEEK_API_KEY)
    });
    return;
  }

  let body;
  try {
    body = await readBody(request);
  } catch (error) {
    writeJson(response, error.statusCode || 400, {
      error: error.message || "无法读取请求"
    });
    return;
  }

  try {
    const url = new URL(
      request.url || "/",
      `http://${request.headers.host || "127.0.0.1"}`
    );
    const webRequest = new Request(url, {
      method: request.method,
      headers: toHeaders(request.headers),
      body: ["GET", "HEAD"].includes(request.method || "") ? undefined : body
    });
    const webResponse = await worker.fetch(webRequest, ENV, {
      waitUntil(promise) {
        Promise.resolve(promise).catch((error) => {
          console.error("Background task failed:", error.message);
        });
      }
    });

    response.statusCode = webResponse.status;
    webResponse.headers.forEach((value, key) => {
      response.setHeader(key, value);
    });
    response.end(Buffer.from(await webResponse.arrayBuffer()));
  } catch (error) {
    console.error("Request failed:", error.message);
    writeJson(response, 500, { error: "服务暂时不可用" });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Translation Lab server listening on 0.0.0.0:${PORT}`);
});

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;

    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        const error = new Error("请求内容过大");
        error.statusCode = 413;
        reject(error);
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

function toHeaders(rawHeaders) {
  const headers = new Headers();
  Object.entries(rawHeaders).forEach(([name, value]) => {
    if (Array.isArray(value)) {
      value.forEach((item) => headers.append(name, item));
    } else if (value !== undefined) {
      headers.set(name, value);
    }
  });
  return headers;
}

function writeJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Content-Length", Buffer.byteLength(body));
  response.end(body);
}
