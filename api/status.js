// Owner check + daily keep-alive (cron). Shows device info and print capabilities.
// Use: /api/status?key=YOUR_ADMIN_KEY
const { getAccessToken, apiHeaders, API_URL } = require("./_epson");

module.exports = async (req, res) => {
  const cronOk =
    process.env.CRON_SECRET &&
    req.headers.authorization === `Bearer ${process.env.CRON_SECRET}`;
  const adminOk = process.env.ADMIN_KEY && req.query.key === process.env.ADMIN_KEY;
  if (!cronOk && !adminOk) return res.status(401).json({ error: "Unauthorized" });

  try {
    const token = await getAccessToken();
    const h = apiHeaders(token);
    const info = await (await fetch(`${API_URL}/devices/info`, { headers: h })).json();
    const out = { info };
    if (adminOk) {
      out.capability = await (await fetch(`${API_URL}/capability/document`, { headers: h })).json();
    }
    res.status(200).json(out);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
