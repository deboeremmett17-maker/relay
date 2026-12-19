import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "relay-test-"));
process.env.DATA_DIR = dir;
process.env.APP_SECRET = "test-secret-test-secret-test-secret-1234";
process.env.APP_URL = "https://relay.example.com";
