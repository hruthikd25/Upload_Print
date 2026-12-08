// Epson sends the owner back here with ?code=...
const { redis, tokenRequest, saveTokens } = require("./_epson");

module.exports = async (req, res) => {
  const allowed = await redis.get("epson:authorizing");
  if (!allowed) return res.status(403).send("Not expecting an authorization. Start from /api/authorize.");

  const code = req.query.code;
  if (!code) return res.status(400).send("Missing code.");

  try {
    const data = await tokenRequest({
      grant_type: "authorization_code",
      code,
      redirect_uri: process.env.REDIRECT_URI,
      client_id: process.env.EPSON_CLIENT_ID,
    });
    await saveTokens(data);
    await redis.del("epson:authorizing");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.status(200).send("<h2>Printer linked.</h2><p>You can close this tab and test printing from the home page.</p>");
  } catch (e) {
    res.status(500).send("Linking failed: " + e.message);
  }
};
