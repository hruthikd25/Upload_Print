// Customers send a PDF here. Runs: capability-free job create -> upload -> print.
const { redis, getAccessToken, apiHeaders, readBody, API_URL } = require("./_epson");

const MAX_BYTES = 4 * 1024 * 1024;   // Vercel request limit is ~4.5 MB
const MAX_PER_HOUR = 5;              // prints per IP per hour
const MAX_COPIES = 3;

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  try {
    // Optional access code (set PRINT_CODE in Vercel to enable)
    if (process.env.PRINT_CODE && req.headers["x-print-code"] !== process.env.PRINT_CODE) {
      return res.status(401).json({ error: "Wrong access code." });
    }

    // Rate limit per IP
    const ip = (req.headers["x-forwarded-for"] || "unknown").split(",")[0].trim();
    const rlKey = `rl:${ip}`;
    const count = await redis.incr(rlKey);
    if (count === 1) await redis.expire(rlKey, 3600);
    if (count > MAX_PER_HOUR) {
      return res.status(429).json({ error: "Too many prints. Try again later." });
    }

    // Validate file
    const file = await readBody(req);
    if (!file.length) return res.status(400).json({ error: "No file received." });
    if (file.length > MAX_BYTES) return res.status(413).json({ error: "File too large (max 4 MB)." });
    if (file.slice(0, 4).toString() !== "%PDF") {
      return res.status(400).json({ error: "Only PDF files are accepted." });
    }

    const colorMode = req.headers["x-color-mode"] === "mono" ? "mono" : "color";
    const copies = Math.min(MAX_COPIES, Math.max(1, parseInt(req.headers["x-copies"], 10) || 1));

    const token = await getAccessToken();
    const h = apiHeaders(token);

    // Is the printer online?
    const info = await (await fetch(`${API_URL}/devices/info`, { headers: h })).json();
    if (info.connected === false) {
      return res.status(503).json({ error: "Printer is offline. Please tell the staff." });
    }

    // 1) Create job
    const jobRes = await fetch(`${API_URL}/jobs`, {
      method: "POST",
      headers: { ...h, "Content-Type": "application/json" },
      body: JSON.stringify({
        jobName: "WebPrint" + Date.now(),
        printMode: "document",
        printSettings: {
          paperSize: "ps_a4",
          paperType: "pt_plainpaper",
          borderless: false,
          printQuality: "normal",
          paperSource: "rear",
          colorMode,
          copies,
        },
      }),
    });
    const job = await jobRes.json();
    if (!jobRes.ok || !job.jobId) {
      return res.status(502).json({ error: "Could not create print job.", detail: job });
    }

    // 2) Upload file
    const upRes = await fetch(`${job.uploadUri}&File=1.pdf`, {
      method: "POST",
      headers: { "Content-Type": "application/pdf" },
      body: file,
    });
    if (!upRes.ok) {
      return res.status(502).json({ error: "File upload to Epson failed.", status: upRes.status });
    }

    // 3) Print
    const printRes = await fetch(`${API_URL}/jobs/${job.jobId}/print`, {
      method: "POST",
      headers: h,
    });
    if (!printRes.ok) {
      const detail = await printRes.text();
      return res.status(502).json({ error: "Print command failed.", detail });
    }

    res.status(200).json({ ok: true, jobId: job.jobId });
  } catch (e) {
    console.error(e);
    const msg = String(e.message || e);
    if (msg.startsWith("NOT_LINKED")) {
      return res.status(503).json({ error: "Printer not set up yet. Please tell the staff." });
    }
    res.status(500).json({ error: "Something went wrong. Please try again." });
  }
};
