const { test } = require("node:test");
const assert = require("node:assert/strict");
const { publicShareLinkLimiter } = require("../middleware/rateLimitMiddleware");

test("public share link limiter returns 429 after its configured request limit", () => {
  const limit = Number(process.env.PUBLIC_LINK_RATE_LIMIT_MAX) || 60;
  const ip = `192.0.2.${Math.floor(Math.random() * 250) + 1}`;
  let allowed = 0;
  let rejectedResponse;

  for (let index = 0; index <= limit; index += 1) {
    const headers = {};
    let statusCode = 200;
    let body;
    const response = {
      set(name, value) {
        if (typeof name === "object") Object.assign(headers, name);
        else headers[name] = value;
        return this;
      },
      status(value) {
        statusCode = value;
        return this;
      },
      json(value) {
        body = value;
        return this;
      },
    };
    let nextCalled = false;

    publicShareLinkLimiter({ ip, socket: {} }, response, () => {
      nextCalled = true;
    });

    if (nextCalled) {
      allowed += 1;
    } else {
      rejectedResponse = { statusCode, body, headers };
    }
  }

  assert.equal(allowed, limit);
  assert.equal(rejectedResponse.statusCode, 429);
  assert.match(rejectedResponse.headers["Retry-After"], /^\d+$/);
  assert.equal(rejectedResponse.headers["X-RateLimit-Remaining"], "0");
  assert.match(rejectedResponse.body.message, /Too many link access requests/);
});
