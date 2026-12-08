// OWNER ONLY. Visit /api/authorize?key=YOUR_ADMIN_KEY once to link the printer.
const { redis, AUTH_URL } = require("./_epson");

module.exports = async (req, res) => {
  if (!process.env.ADMIN_KEY || req.query.key !== process.env.ADMIN_KEY) {
    return res.status(401).send("Unauthorized");
  }

  const clientId = (process.env.EPSON_CLIENT_ID || "").trim();
  const redirectUri = (process.env.REDIRECT_URI || "").trim();

  // Debug view: add &debug=1 to the link to see what is being sent (no secrets shown)
  if (req.query.debug === "1") {
    return res.status(200).json({
      client_id_set: clientId.length > 0,
      client_id_length: clientId.length,
      client_id_first4: clientId.slice(0, 4),
      redirect_uri_sent: redirectUri,
    });
  }

  await redis.set("epson:authorizing", "1", { ex: 600 });

  const url =
    `${AUTH_URL}/authorize?response_type=code` +
    `&client_id=${encodeURIComponent(clientId)}` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&scope=device`;
  res.redirect(302, url);
};
